# Run after a Jekyll build with: bundle exec ruby _tests/structured-data.rb [destination]
require "json"
require "nokogiri"
require "pathname"
require "uri"
require "yaml"

site = Pathname(ARGV.fetch(0, "_site"))
origin = "https://#{site.join('CNAME').read.strip}"
pages = {}
metadata = {}
%w[index people calculator publications].each do |name|
  pages[name] = Nokogiri::HTML5(site.join("#{name}.html").read)
  scripts = pages[name].css('head script[type="application/ld+json"]')
  abort "Expected a single JSON-LD block on #{name}" unless scripts.size == 1
  metadata[name] = JSON.parse(scripts.first.content)
  abort "Invalid context on #{name}" unless metadata[name]["@context"] == "https://schema.org"
end

graph = metadata.fetch("index").fetch("@graph").to_h { |node| [node["@type"], node] }
website = graph.fetch("WebSite")
lab = graph.fetch("ResearchOrganization")
abort "Homepage mismatch" unless website["url"] == "#{origin}/" && website["name"] == "Hi-PHI Lab"
abort "Lab name mismatch" unless website["alternateName"] == lab["name"] && lab["alternateName"] == website["name"]
abort "Incorrect publisher" unless website.dig("publisher", "@id") == lab.fetch("@id")

pi = metadata.fetch("people")
abort "Expected just the PI" unless pi["@type"] == "Person" && pi["name"] == "Cameron R. Taylor"
profile = pages["people"].at_css("##{URI(pi.fetch('@id')).fragment}")
abort "Missing PI profile" unless profile && profile.text.include?("#{pi['name']}, #{pi['honorificSuffix']}")
abort "Title mismatch" unless profile.text.include?(pi.fetch("jobTitle"))
abort "Affiliation mismatch" unless pi["affiliation"] == lab.fetch("parentOrganization") && pi.dig("memberOf", "@id") == lab["@id"]
abort "Profile links changed" unless pi["sameAs"] == %w[
  https://orcid.org/0000-0001-7618-0544
  https://scholar.google.com/citations?hl=en&user=ECmR0YkAAAAJ
  https://bme.unc.edu/bme-person/cameron-taylor/
]
[lab.fetch("logo"), pi.fetch("image")].each do |url|
  abort "Missing image: #{url}" unless url.start_with?("#{origin}/") && site.join(url.delete_prefix("#{origin}/")).file?
end

app = metadata.fetch("calculator")
page = pages.fetch("calculator")
abort "Calculator type mismatch" unless app["@type"] == "WebApplication" && app["isAccessibleForFree"] == true
abort "Incorrect calculator owner link" unless app.dig("author", "@id") == pi["@id"] && app.dig("isPartOf", "@id") == website.fetch("@id")
abort "Calculator URL mismatch" unless app["url"] == page.at_css('link[rel="canonical"]')["href"]
abort "Calculator name mismatch" unless app["name"] == page.at_css("h1").text
abort "Description mismatch" unless app["description"] == page.at_css('meta[name="description"]')["content"]

# Check the actual rendered order, including author names, against the publication data.
items = metadata.fetch("publications").fetch("itemListElement")
papers = YAML.load_file(File.join(__dir__, "../_data/publications.yml"))["publications_by_year"].flat_map { |g| g["papers"] }
entries = pages.fetch("publications").css(".year-section .paper-entry")
abort "Publication count mismatch" unless items.size == entries.size && entries.size == papers.size && items.any?
dois = []
items.each_with_index do |entry, i|
  article = entry.fetch("item")
  title = article.fetch("name")
  html = entries[i]
  paper = papers[i]
  abort "Wrong list position: #{title}" unless entry["position"] == i + 1 && article["@type"] == "ScholarlyArticle"
  abort "Title mismatch: #{title}" unless title == paper["title"] && title.upcase == html.at_css(".paper-title").text
  abort "Year mismatch: #{title}" unless article["datePublished"] == html.parent.at_css(".paper-year").text
  abort "Venue mismatch: #{title}" unless article.dig("isPartOf", "name") == html.at_css(".paper-authors i").text
  authors = article.fetch("author")
  abort "Author order mismatch: #{title}" unless authors.map { |a| a["name"] } == paper["authors"].map { |a| a["name"] }
  authors.each do |author|
    expected_id = author["name"] == pi["name"] ? pi["@id"] : nil
    abort "Wrong author identity: #{title}" unless author["@id"] == expected_id
  end
  if paper["doi"]
    doi = article.fetch("identifier").fetch("value")
    abort "DOI mismatch: #{title}" unless doi == paper["doi"] && article["url"] == "https://doi.org/#{doi}"
    dois << doi.downcase
  end
  next unless paper["pdf"]

  link = URI.join(origin, html.at_css(".download-link")["href"]).to_s
  refs = [article.dig("encoding", "contentUrl"), article.dig("subjectOf", "url"), article["isBasedOn"]].compact
  abort "Manuscript link mismatch: #{title}" unless refs == [link]
end
abort "Repeated DOI" unless dois.uniq == dois
puts "Verified #{pages.size} pages, PI identity, #{items.size} articles and #{dois.size} DOIs"
