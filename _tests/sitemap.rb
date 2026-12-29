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
  url.sub(%r{/index\.html\z}, "/") if url.start_with?("#{origin}/")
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
  canonical = Nokogiri::HTML(file.read).at_css('link[rel="canonical"]')
  abort "Conflicting canonical for #{url}" if canonical && canonical["href"] != url
end

puts "Verified robots.txt and #{urls.length} unique sitemap URLs in #{site}"
