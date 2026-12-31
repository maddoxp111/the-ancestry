# The Ancestors

A code-protected family archive. Each visitor chooses a viewpoint or enters as a guest. The complete tree, fan chart, directory, personal timelines, scanned records, maps, book and photographs all use the same collection.

## Running the site

Deploy this repository to Vercel with the Other framework preset. The static output is `public` and the server endpoint is `api/unlock.js`. Use Vercel's local development environment for a full local test. There is no front-end build step.

Keep deployment environment variables private. `FAMILY_CODE` is the shared code. `ARCHIVE_KEY` is a base64-encoded 32-byte key. Keep both out of source control, client bundles and build logs. Do not expose secrets to unreviewed preview branches.

## Administration and sign-in

Open `/admin` on the production domain. Set the production-only secrets `ADMIN_PASSWORD` and `JOURNAL_SECRET` in addition to the original archive credentials. Use at least 32 cryptographically random bytes encoded as base64url for the latter. It protects private journal contents and sessions. Back it up securely. Losing or changing it makes stored updates unreadable. Change the password and redeploy to invalidate old administrator sessions. Keep preview deployments isolated from production secrets.

Connect a private Vercel Blob store and enable the queue consumer specified in vercel.json. The Node functions require Node 24 and the production project’s queue credentials. Activity, photos and the optional OpenAI key are encrypted before storage. Shares and biographies load published updates through signed-in endpoints. The shared archive key cannot decrypt the admin store. Two independently signed, HttpOnly, Secure cookies last a year and renew on use. Sign out on a shared device to clear both sessions.

In AI settings, enter an OpenAI API key with model read, Responses and GPT-6 Luna access. The key is verified against the model endpoint and never sent back to the browser. An optional server-side `OPENAI_API_KEY` takes precedence. Connecting a key starts any waiting submissions. Imports use the project's API allowance and may incur charges. A ChatGPT subscription is separate from API billing.

Send up to 30 public URLs per submission, or choose a profile for a note, biography revision or photograph. A link selection and context apply to the whole batch. Leave the person blank to match links separately. Check link access previews source text without submitting a job or calling the model. The source reader supports public HTML, text, PDFs with a text layer and still photographs. It does not log into external services or transcribe video. For a page you can view, open the Browser clipper or Import file in Links. Only submit material you have permission to share. OpenAI processes the submitted evidence, selected profile context and optional uploaded image. The writing request uses store=false. Optional same-publisher web discovery uses public link information only.

The signed background worker validates job ownership before writing. Ambiguous matches and sensitive updates require review. The editor can cancel, retry, publish a draft, undo a publication or remove an unpublished job. Removing the API key prevents new requests. A call already in progress may finish. Undo hides a post from the shared site on the next load and keeps its private history until deleted. The original encrypted collection, downloadable books and device-only notebook are independent of these additions. Use What’s new to check an open tab for changes.

## Source imports and books

For family photo uploads, use **Year taken** when the date is known. Select a profile and tap the person in the preview. The slider adjusts the zoom area and the arrow keys move it. Use **Mark another person** for the rest of the group. Only the named subject receives the generated biography. All marked people receive the same photograph and zoom positions on publication, including a portrait if the profile has none. An unmarked photograph is listed as related. Marks saved by a visitor in the reader remain private to that browser.

One public Hudl athlete URL covers the profile and About pages. A public individual highlight link focuses on one listed clip. Film titles can identify a season or an opponent. A title alone does not establish a game date or a result. For a box score visible only in a saved video, use **Text, screenshots and saved highlights**. The browser seeks near the end and lets the editor check the frame. Only the attached still is submitted for transcription. The original video stays on the device. Individual performance cards supply clip citations and posting dates. Team clips, account milestones and private data are excluded. LinkedIn and Instagram imports use available public content. X posts can also use the provider’s public embed endpoint. If direct reading fails for an eligible LinkedIn profile, Instagram post or reel, or X post, the worker can request a public search excerpt for that exact link. This optional OpenAI search may incur charges. The search receives only the canonical URL. A different profile with the same name cannot supply evidence. Search excerpts require review.

### When a link needs a source

Open the **Needs source** entry in Activity to continue with the original link and person. Use only material you have permission to share. Check the preview for private details before selecting **Send to AI**.

- On desktop Chrome or Edge, use [Browser clipper](https://the-ancestry.vercel.app/admin#clipper) to preview the displayed page or selected text and open a draft. See [installation instructions](clipper/README.md).
- Choose **Import saved file** for a PDF with a text layer, a text file or a saved HTML page. For example, use a profile’s Save to PDF option or your browser’s Print menu. The editor accepts PDFs up to 24 MB and text or HTML files up to 3 MB. It extracts up to 48 pages and 48,000 characters. For PDFs larger than 3 MB the browser extracts text locally and only that text travels to the authenticated server for cleaning. Previewing an import does not store the file or send it to AI. A document can also start a new import without a link if you choose a person.
- Under **Page text and screenshots**, paste text or add up to four cropped screenshots. A screenshot stays private and is excluded from the family album.

Clips, uploaded text and screenshot transcriptions require review before publication. The editor does not accept social media credentials. Some sites restrict reading, embedding or saving their content.

Profile tabs in the same batch are grouped before processing. The worker checks previously published content for that subject, compares evidence and dates, and checks again when saving. An unchanged import may show as Already covered. Rechecking a source can add new information. For a previously imported profile whose only events were account registration, the old publications are retired in the same save as the correction. Failed requests leave the earlier publications in place.

Digital memoirs are built from the published journal when the archive opens. A new episode with enough supporting detail can create a chapter in a life story, or start a new one. Shorter updates can change a biography without a new chapter. The reader’s print action includes the live copy. Existing downloadable editions remain snapshots. Undo and biography revisions also update live reading views.

## Privacy and maintenance

The API checks the shared code and returns the archive key to authorized browsers. Data and scans in public/records are encrypted using AES-256-GCM with a fresh 12-byte IV prepended to each ciphertext and the 16-byte tag appended. The key stays in page memory until refresh. Viewing as a relative changes the chart perspective only. Anyone who unlocks the archive can save its contents. Rotating a code does not revoke downloaded copies.

To update a record, use the private source dataset and repack with a fresh nonce for each file. Compress the JSON with gzip before encrypting `compact.bin`. Browsers without native decompression use `collection.bin`, an encrypted manifest listing individually encrypted parts of the same uncompressed JSON. Check that both copies decode to identical bytes before deploying. Never commit plaintext personal records. Deployment changes to environment variables require a new deployment.

## Views, books and saved items

Guests can select a tree center and explore any branch. Choosing a viewpoint adds relationship labels and opens the Family view. The Ancestry tab and the Everyone chart remain available to every visitor.

After unlocking, open Book to read the library, browse illustrated albums or download a printable edition. The bookmark button saves a profile, record, chapter or album page. Bookmarks for named viewpoints are encrypted in browser storage using a separate derived key. Visitors with the shared code on that browser can choose any viewpoint, including one with saved items. Guest bookmarks last until the page reloads. Clearing site data removes local bookmarks.

The illustrated books use encrypted page images with links to the original records. The branch reader builds a book for any person in this browser. Its pages link to profiles inside the archive. Printing sends no requests to an external PDF service. Files saved with Print or Download are readable outside the archive and should be shared privately.

The reader and server apply the encrypted supplement in `public/records/edition.bin` to the matching base archive before replaying published updates. Approved corrections are scoped to the original subject, publication identifier and time so an undo or a replacement never resurrects an old passage. Keep this supplement and the base edition together when deploying. A shared volume may list several participants for a single chapter and can also be available to the whole family. Redirects map retired book references and their numbered chapters to their successors.

For faster first visits the page can also name a compressed supplement in the `archive-supplement` meta element. It is an encrypted gzip stream of JSON with two properties. `release` must equal the current `archive-edition` value, and `patch` must equal the complete decrypted edition object. Use a fresh nonce and verify both forms on every publication. Removing the optional meta element restores the full download. Old readers, the server, and browsers without decompression support continue to use the original file.

Shared links use the same code screen. Keep chapter and album page numbers stable after release. The update indicator uses a public edition identifier. Names and notes about each edition remain inside the encrypted archive.

## Browsing the archive

The timeline and archive start with the entire collection. Select a branch, or choose **Close family** from a named viewpoint. Date filters, order and the text query work together across every match. The browser draws additional rows as you scroll. **More results** also works without automatic scrolling.

An index extract presents a single row of published tabular data. To verify an entry, open **See the original fields** for the verbatim values, the position in the source file, an export of just that row or a link to the original dataset. A highlighted reading copy is distinct from a certificate. Some profiles link to **Compare birth records**, where you can follow each account back to the available page or citation.

In the Military collection, **See the Army codes** reveals the selected fields of an enlistment entry. You can save them as a CSV and check the station in the linked directory. The image is a reading copy of the National Archives data. Service numbers are omitted. **Compare the records** opens supporting documents and highlights the relevant section when available. Entries marked **Possible match** still need corroboration.

## Reading a memoir

Select **Read alongside** on an image or document to read the passages that use it while keeping the original in view. Entries distinguish a chapter illustration from a record linked through a citation. A citation link requires the same source, a single matching record and a shared subject. Open a chapter in its own tab to read the rest of the book.

Filter the memoirs by subject, family, length or reading status. In a chapter, the left and right arrow keys turn pages. On a book's last page, **Mark as finished** moves it into the Finished filter. The reader remembers the chapter when reading straight through as well.

In **Places**, choose **Books** to find chapters illustrated by a record from a particular place. Search by place, book title, name or source title. Selecting a chapter preserves the year, place, map position and search on return. The years refer to the dates on the records. A location may be where a document was made or published. A person's residence can be different.

When relatives share an identical event, the timeline and the place list group their entries after applying the current filters. Select a name to see the source in that person’s timeline. Changes to one person’s account do not replace the others.

An ordered memoir can interleave published contributions and edited chapters. Its **order** holds reading positions, and **linkOrder** preserves the original links when chapters move. Append new keys to **linkOrder**. Removing a contribution leaves the old link empty so another chapter cannot inherit it.

Use **Books with maps** to find memoirs with at least two distinct locations. On a title page, open **Places in the records** and choose a numbered pin to see the supporting illustrations and chapters. These pins follow chapter order. Only a documented itinerary has a connecting line. Select a stop to read the relevant passage of a document, or print the book with its map and key. The optional regional layer uses Natural Earth 1:10m land and lakes and U.S. Census county lines from US Atlas. It loads locally when needed and makes no third-party location requests.

Progress is specific to the current viewpoint and browser. Guest positions are temporary. For a named viewpoint, a key derived separately from the archive key encrypts positions in local storage on this device. People using the same device and viewpoint can see those positions. **Reading history** lets a reader remove one position or clear that viewpoint's history. This leaves saved bookmarks and family memories intact. If the browser disallows storage, the current visit can still use reading positions.

## Photo labels

A photograph can be relevant to someone who does not appear in it. The photo selector uses individual positions on the original image. The viewer distinguishes confirmed names, possible identifications and text on memorials. A record link can also point to a highlighted person. Its fragment uses opaque references. Anyone opening it still needs the family code.

Label corrections made in the viewer affect that browser only. After unlock, the client derives a separate key with HKDF-SHA-256 and stores the corrections as an AES-GCM ciphertext. “Restore published labels” clears changes to a photograph. “Copy changes” prepares a note for private review. No change is sent automatically. Site-wide changes require updating the private source and publishing a new edition.

Downloadable editions reflect the published records. Each file is divided into encrypted parts and served on demand. When publishing new identifiers, preserve links to older records through the index of aliases.

## Family memories

An unlocked visitor can add a story or photo to a profile. The browser stores each memory in IndexedDB with AES-GCM encryption, including the person's archive identifier, photo positions and story. Site visitors who unlock the archive in the same browser profile can read those memories. The archive does not upload them or include them in its published editions.

Use **Family memories → Export all** to back up local entries before clearing browser storage or changing devices. A relative can use **Open file** after unlocking the same archive to review an encrypted .ancestors file and choose whether to import it. An import leaves existing entries intact. Site access is required to read a file, so share it only with intended recipients. Keep the archive key stable across editions. The local notebook and the exported files each use their own key derived from it.

A family member can link a story to more than one sibling. A story link does not label anyone in a photo. Profiles with a **Files** button can export just the memories associated with that profile. The file includes the complete selected memories and their photos.

Some profiles offer newspaper matches for review. These reports use a similar name and place, and the source may refer to someone else. They stay separate from the biography, timeline and books. A reader who recognizes a person can create an editable local memory with a link to the publication. The review screen gives the publication date. The memory starts with just the event year.

## Two lives

In a profile’s Family section, use **Shared with** to pick a second person. The same collection opens under **Shared** when comparing timelines. A photograph needs two confirmed labels. An archive record can link to both people even when only one is named in the marked passage. Open either label to see its position. A book can tell the two stories in different chapters. Links beneath each book lead to chapters that include both people.

Use **Share** in Two lives for a link to the current comparison. Names and search words stay out of the link. Other readers still need archive access. Labels saved on one device can change which photos that device shows in a comparison.

**New arrivals** groups all books from the most recent publication day (UTC). Each entry in **What’s new** also links to its own set of books. In **Updated books**, select any new or revised chapter to open it directly. The back button in the reader returns to the same edition and list. When a chapter is inserted, existing shared links, saved places and bookmarks follow the chapter they originally opened.

## Family PDFs and contributions

Open **Book → Family PDFs** or `/#family-pdfs` after family sign-in. A link of the form `/#d-<opaque reference>` opens a title, page count, size, related reading and a download button. **Share link** copies a protected page address. It does not distribute the PDF or provide a code. Once saved, PDFs are ordinary local files and should stay within the family.

The private supplement supplies the print edition menu, cover thumbnails and associations to existing reading lists, profiles and books. Print files are split into individually encrypted chunks under `public/records`. Keep unencrypted documents, contribution data, secrets and build inputs out of the repository. An updated print copy should use the same reference and new encrypted chunk names. Ensure that each downloaded file matches the approved PDF before announcing a release.

Use **Share a record** on a profile or a PDF page, or open `/?contribute=1`. Relatives can send multiple image or PDF attachments, a source or private folder link, and a note. Grant the editor access to private folders separately. When a site requires sign-in, attach an authorized copy or excerpt and identify the passenger, page or event. Never submit an account password. The editor reviews these records in the admin family inbox. The original submission stays private. Review the entire page for sensitive details and confirm the intended person before sharing any excerpt.

Use **Names and notes** on each file to identify different people, record page numbers or add a caption. The form supports original JPEG, PNG, WebP and PDF files up to 24 MB each. A sender can choose smaller JPEG copies of images over 3 MB, including originals up to 35 MB. Keep the form open until it confirms receipt. If interrupted, **Retry unsent files** continues unfinished transfers while that form is open. The editor can search by sender, relative, filename or notes and download the original submission from the inbox.

The server encrypts attachments larger than 3 MB in separate parts and verifies the reassembled file against the sender’s SHA-256 checksum. Incomplete uploads never enter the inbox. An abandoned transfer expires after 24 hours. Subsequent file uploads reclaim expired parts. Resending the same bytes and notes under a different filename does not create another entry.

## Credits

DM Sans and Libre Caslon Text under the SIL Open Font License. Icons by Lucide. D3 and TopoJSON for graphics. World Atlas and US Atlas use Natural Earth and US Census data. License notices appear in the book credits and in maps.js.

## Browsing a life by year

On a profile, choose a dated portrait under **Album** to see all the pictures of that person from the selected year. The album controls also filter by relative or include the whole family. Use the arrows to move among available years. Undated images remain available. A record date can describe publication. **Clear filters** restores the entire album.

Select the event beneath the album filters to open that year's timeline. A photo count beside a timeline year opens the corresponding pictures. **Print photos** uses the current selection. Relatives can follow **Share album** and **Share year** links after family sign-in and viewpoint selection. A shared album uses the profile reference, an optional subject or category and the year. It never sends a search query, private memory or local label change. Local labels can affect the pictures displayed in a browser.
