# Victor Kapesa Construction & Maintenance

3D website. On the home page a house gets built as you scroll, one service at a time.

- `npm install`, then `npm run dev` to work on it
- `npm run build` writes the site to `dist/`
- Every push to `main` deploys to GitHub Pages

Text is in each page, and the phone numbers are also in `partials/`. The WhatsApp number for the quote form is in `src/main.js`.
The 3D house is in `src/house.js`, and photos are in `public/photos/`.

## Pages

- `index.html`: home, with the scrolling 3D build
- `services/`: overview plus one page for each service
- `work/`, `about/`, `contact/`
- `partials/`: the header, footer, sky and call-to-action shared by every page. `{{root}}` in a link becomes the right path back to the home folder.
- `tools/stills.html`: renders the pictures in `public/stages/` (open it with `npm run dev`; it isn't published)
