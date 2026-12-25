# Local Riftbound card images

The game uses official card scans and illustration crops from Riot's [Riftbound card gallery](https://playriftbound.com/en-us/card-gallery/). These assets are **not included in the Git repository** and are not covered by the project's WTFPL licence. Riftbound and League of Legends are trademarks of Riot Games; this unofficial project is not endorsed by Riot Games.

## Download or update the local copy

With Node 22 available through the project dependencies, run:

```bash
npm run cards
```

The script reads the official collector code on every card, legend, and battlefield in `src/shared/`, then downloads two WebP files per item into `public/cards/`:

- `<internal-id>.webp`: complete official card scan;
- `<internal-id>-art.webp`: illustration crop used by small play pieces.

It also writes `public/cards/manifest.json` recording each source URL and the download time. Existing files are kept unless you run `npm run cards -- --force`. No ImageMagick or other image package is needed. The running game uses only these local files, not Riot hotlinks.

`public/cards/` is deliberately listed in `.gitignore`. Do not commit or push the downloaded images. Run the script again after changing collector codes or after removing the local directory. The development server and production build need these files present before cards are displayed.
