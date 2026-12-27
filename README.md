# The Ancestors

A code-protected family archive. Each visitor chooses a viewpoint or enters as a guest. The complete tree, fan chart, directory, personal timelines, scanned records, maps, book and photographs all use the same collection.

## Running the site

Deploy this repository to Vercel with the Other framework preset. The static output is `public` and the server endpoint is `api/unlock.js`. Use Vercel's local development environment for a full local test. There is no front-end build step.

Configure two sensitive environment variables in the trusted deployment. `FAMILY_CODE` is the shared code. `ARCHIVE_KEY` is a base64-encoded 32-byte key. Keep both out of source control, client bundles and build logs. Do not expose secrets to unreviewed preview branches.

## Privacy and maintenance

The API checks the shared code and returns the archive key to authorized browsers. Data and scans in public/records are encrypted using AES-256-GCM with a fresh 12-byte IV prepended to each ciphertext and the 16-byte tag appended. The key stays in page memory until refresh. Viewing as a relative changes the chart perspective only. Anyone who unlocks the archive can save its contents. Rotating a code does not revoke downloaded copies.

To update a record, use the private source dataset and repack with a fresh nonce for each file. Compress the JSON with gzip before encrypting `compact.bin`. Browsers without native decompression use `collection.bin`, an encrypted manifest listing individually encrypted parts of the same uncompressed JSON. Check that both copies decode to identical bytes before deploying. Never commit plaintext personal records. Deployment changes to environment variables require a new deployment.

## Views, books and saved items

Guests can select a tree center and explore any branch. Choosing a viewpoint adds relationship labels and opens the Family view. The Ancestry tab and the Everyone chart remain available to every visitor.

After unlocking, open Book to read the library, browse illustrated albums or download a printable edition. The bookmark button saves a profile, record, chapter or album page. Bookmarks for named viewpoints are encrypted in browser storage using a separate derived key. Visitors with the shared code on that browser can choose any viewpoint, including one with saved items. Guest bookmarks last until the page reloads. Clearing site data removes local bookmarks.

The illustrated books use encrypted page images with links to the original records. The branch reader builds a book for any person in this browser. Its pages link to profiles inside the archive. Printing sends no requests to an external PDF service. Files saved with Print or Download are readable outside the archive and should be shared privately.

Shared links use the same code screen. Keep chapter and album page numbers stable after release. The update indicator uses a public edition identifier. Names and notes about each edition remain inside the encrypted archive.

## Photo labels

A photograph can be relevant to someone who does not appear in it. The photo selector uses individual positions on the original image. The viewer distinguishes confirmed names, possible identifications and text on memorials. A record link can also point to a highlighted person. Its fragment uses opaque references. Anyone opening it still needs the family code.

Label corrections made in the viewer affect that browser only. After unlock, the client derives a separate key with HKDF-SHA-256 and stores the corrections as an AES-GCM ciphertext. “Restore published labels” clears changes to a photograph. “Copy changes” prepares a note for private review. No change is sent automatically. Site-wide changes require updating the private source and publishing a new edition.

Downloadable editions reflect the published records. Each file is divided into encrypted parts and served on demand. When publishing new identifiers, preserve links to older records through the index of aliases.

## Family memories

An unlocked visitor can add a story or photo to a profile. The browser stores each memory in IndexedDB with AES-GCM encryption, including the person's archive identifier, photo positions and story. Site visitors who unlock the archive in the same browser profile can read those memories. The archive does not upload them or include them in its published editions.

Use **Family memories → Export all** to back up local entries before clearing browser storage or changing devices. A relative can use **Open file** after unlocking the same archive to review an encrypted .ancestors file and choose whether to import it. An import leaves existing entries intact. Site access is required to read a file, so share it only with intended recipients. Keep the archive key stable across editions. The local notebook and the exported files each use their own key derived from it.

A family member can link a story to more than one sibling. A story link does not label anyone in a photo. Profiles with a **Files** button can export just the memories associated with that profile. The file includes the complete selected memories and their photos.

Some profiles offer newspaper matches for review. These reports use a similar name and place, and the source may refer to someone else. They stay separate from the biography, timeline and books. A reader who recognizes a person can create an editable local memory with a link to the publication. The review screen gives the publication date. The memory starts with just the event year.

## Credits

DM Sans and Libre Caslon Text under the SIL Open Font License. Icons by Lucide. D3 and TopoJSON for graphics. World Atlas and US Atlas use Natural Earth and US Census data. License notices appear in the book credits and in maps.js.
