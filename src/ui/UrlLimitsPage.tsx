import { TopBar } from './TopBar';

/** Explains what loading a document from a link can and cannot do. Reached from Home's "(limits apply)". */
export function UrlLimitsPage() {
  return (
    <>
      <TopBar title="Home" back="#/" backLabel="Back to Home" />
      <main className="wrap settings url-limits">
        <h1>Loading from a link</h1>
        <p className="set-lede">Paste a link on the Upload page and your browser fetches the file directly, with no server in between.</p>

        <section>
          <h2>Links to PDFs are especially useful here</h2>
          <p>A great many documents live online as PDFs, and links to them are exceptionally useful in Advanced Scroll. When a site allows your browser to fetch the file directly, pasting the link opens the PDF straight into the reader with full fuzz-box and heading navigation, with no downloading or hunting for the file first. The same goes for direct links to <code>.txt</code>, <code>.md</code>, <code>.epub</code>, <code>.docx</code>, <code>.html</code> and <code>.json</code> files on sites built for open access, such as raw GitHub files, public CDNs and open data APIs.</p>
        </section>

        <section>
          <h2>Why some links won’t load</h2>
          <p>Advanced Scroll runs entirely in your browser, with no server of its own. For safety, browsers stop one website from downloading files from another unless the other site explicitly allows it. This is called cross-origin access (CORS). When a site doesn’t allow it, the link can’t be loaded.</p>
        </section>

        <section>
          <h2>How common that is</h2>
          <p>Quite common. Most ordinary websites, news and company sites, many university and government PDF servers, and cloud file-sharing pages block direct browser downloads from other sites by default. Sites built for direct access, such as raw GitHub files, public CDNs set up for open access, and open data APIs, work most reliably.</p>
        </section>

        <section>
          <h2>Web pages aren’t browsed live</h2>
          <p>When a link to a regular web page loads, only that one page’s text and headings are read into the reader, just as if you had uploaded an HTML file. The page’s menus and scripts aren’t run, and linked pages aren’t pulled in, so you move through it with Advanced Scroll rather than clicking around the website.</p>
        </section>

        <section>
          <h2>If a link is blocked</h2>
          <p>Download or save the file to your device, then choose it on the <a href="#/upload">Upload page</a>. Either way, everything stays on your device.</p>
        </section>

        <section>
          <h2>Link rules and supported formats</h2>
          <p>Only links that start with <code>http://</code> or <code>https://</code> can be loaded.</p>
          <p>Supported formats: <code>.pdf</code>, <code>.epub</code>, <code>.docx</code>, <code>.txt</code>, <code>.md</code> / <code>.markdown</code>, <code>.html</code> / <code>.htm</code>, and <code>.json</code>.</p>
          <p>Not supported: scanned or image-only PDFs (they need OCR), legacy <code>.doc</code>, RTF, ODT, and LaTeX.</p>
        </section>
      </main>
    </>
  );
}
