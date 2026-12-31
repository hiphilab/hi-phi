# Run after a Jekyll build with: bundle exec ruby _tests/sitemap.rb [destination]
require "nokogiri"
require "pathname"
require "uri"

site = Pathname(ARGV.fetch(0, "_site"))
origin = "https://#{site.join("CNAME").read.strip}"
rules = site.join("robots.txt").read.lines.map(&:strip).reject(&:empty?)
expected = ["User-agent: *", "Allow: /", "Sitemap: #{origin}/sitemap.xml"]
abort "Unexpected robots.txt directives: #{rules.inspect}" unless rules == expected

sitemap = Nokogiri::XML(site.join("sitemap.xml").read) { |config| config.strict.nonet }
ns = { "sm" => "http://www.sitemaps.org/schemas/sitemap/0.9" }
entries = sitemap.xpath("/sm:urlset/sm:url", ns)
urls = entries.map do |entry|
  locations = entry.xpath("sm:loc", ns)
  abort "Expected one location per URL" unless locations.size == 1
  locations.first.text
end
abort "Duplicate sitemap locations" unless urls.uniq == urls

# Use the main menu as the minimum set, including resources in the dropdown.
home = Nokogiri::HTML(site.join("index.html").read)
menu = home.css("nav a[href]").filter_map do |link|
  url = URI.join(origin, link["href"]).to_s
  url if url.start_with?("#{origin}/")
end
required = menu | ["#{origin}/", "#{origin}/calculator.html"]
missing = required - urls
abort "Missing sitemap entries: #{missing.join(', ')}" unless missing.empty?

urls.each do |url|
  path = URI.parse(url).path
  abort "Unexpected sitemap URL: #{url}" unless path&.start_with?("/") && url == origin + path
  abort "Use the directory URL for #{url}" if path.end_with?("/index.html")
  if path.start_with?("/assets/publications/") || %w[/news.html /culture.html /projects.html].include?(path)
    abort "Unexpected download or off-menu page: #{url}"
  end
  path += "index.html" if path.end_with?("/")
  file = site.join(path.delete_prefix("/"))
  abort "Missing page for #{url}" unless file.file?
end

# Off-menu pages share the same head and must also identify their preferred URL.
pages = site.glob("**/*.html")
pages.each do |file|
  path = file.relative_path_from(site).to_s
  url = "#{origin}/#{path}".sub(%r{/index\.html\z}, "/")
  page = Nokogiri::HTML5(file.read)
  canonicals = page.css('head link[rel="canonical"]').map { |link| link["href"] }
  abort "Expected exactly one canonical for #{url}, got #{canonicals.inspect}" unless canonicals == [url]

  page.css("nav a").each do |link|
    next unless link.text.strip == "HOME" || link.classes.include?("navbar-brand")
    abort "Incorrect home link on #{path}" unless link["href"] == "/"
  end
end

puts "Verified robots.txt, #{urls.length} sitemap URLs and #{pages.length} canonical pages in #{site}"
