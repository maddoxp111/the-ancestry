# The Ancestors page clipper

Use a desktop copy of Chrome or Edge that permits unpacked extensions. Download the ZIP from the archive editor and extract it into a folder you can keep. Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, select **Load unpacked**, and choose the folder that contains `manifest.json`. Pin the clipper to the toolbar for quick access.

1. Open a source you have permission to share. Expand relevant sections using the website’s own controls. Highlight a passage if you only need that section.
2. Click the clipper. Read and edit the text. Check the source URL and remove private details.
3. Click **Open draft**. The archive editor opens in a new tab. Sign in there if needed. Check the person and choose whether to send the draft to AI.

For pages where clipping is unavailable, use **Copy text** and paste it under **Page text and screenshots**, or use **Import file** with a document you are allowed to share. A PDF created using Print can work for pages with inaccessible text.

## How it works

The extension uses the temporary active-tab permission and scripting when you open the popup. It looks at rendered text in the top document. It does not open other pages on the source site, expand controls, read browser cookies, inspect form values, or collect page source. It omits common private panels. Automated filtering can miss sensitive information, so always check the preview.

The clipper has no background service, clipboard reader, analytics or saved history. **Open draft** sends the reviewed URL and text through the browser to a fresh tab at `https://the-ancestry.vercel.app/admin#clip`. Only that editor can accept the draft. No clip data goes in the address. The draft stays in memory until you submit it or close the tab.

To update the extension, replace the extracted files with the new version and select **Reload** on the extensions page. To uninstall it, select **Remove** there.

Developers can run `python3 clipper/build.py` from the repository root to rebuild the ZIP using the Python standard library.
