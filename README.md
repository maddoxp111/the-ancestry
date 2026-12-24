# The Ancestors

A private family archive presented as a responsive fan chart, pedigree and descendants tree. Includes a directory, timeline, scanned documents, map, narrative and print views.

## Running the site

Deploy this repository to Vercel with the Other framework preset. The static output is `public` and the server endpoint is `api/unlock.js`. Use Vercel's local development environment for a full local test. There is no front-end build step.

Configure two sensitive environment variables in the trusted deployment. `FAMILY_CODE` is the shared code. `ARCHIVE_KEY` is a base64-encoded 32-byte key. Keep both out of source control, client bundles and build logs. Do not expose secrets to unreviewed preview branches.

## Privacy and maintenance

The API checks the shared code and returns the archive key to authorized browsers. Data and scans in public/records are encrypted using AES-256-GCM with a fresh 12-byte IV prepended to each ciphertext and the 16-byte tag appended. The key stays in page memory until refresh. Viewing as a relative changes the chart perspective only. Anyone who unlocks the archive can save its contents. Rotating a code does not revoke downloaded copies.

To update a record, use the private source dataset and repack with a fresh nonce for each file. The two encrypted indexes hold the same JSON data. Before encryption, gzip the payload for `compact.bin` and leave it uncompressed for `collection.bin`, the fallback for browsers without native decompression. Never commit plaintext personal records. Deployment changes to environment variables require a new deployment.

## Credits

DM Sans and Libre Caslon Text under the SIL Open Font License. Icons by Lucide. D3 and TopoJSON for graphics. World Atlas and US Atlas use Natural Earth and US Census data. License notices appear in the book credits and in maps.js.
