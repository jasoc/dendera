Read CLAUDE.md first (especially the "Oggi" / 3D paragraph and the conventions).

Task: in `src/frontend/src/app/components/body-sky.ts`, replace the flat body silhouette (`silhouette()`) with a **body drawn as a constellation**. Keep the style of the rest of the 3D: flat iconography (the same icons as the timeline, from `core/sky-icons.ts`) in an orientable space.

What it should look like:
- The body nodes (`ANCHORS`, x/y only; the figure group faces the camera) become **stars**: small flat sparks in the style of `starTexture()`. Each one is sized and coloured by its light and valence, as `drawLights` already computes. A lit node twinkles softly.
- **Thin lines** join them into a human figure, like the constellations in `drawConstellations` (cyan, low opacity):
  - head, neck, shoulders, arms, spine, pelvis, legs, feet;
  - a fixed list of segments between anchor points, plus a few "skeleton" points where no node exists (hands, elbows, ankles).
- Optional: a very faint halo of tiny points in the shape of the figure, so it reads as a body from afar.
- Nodes, hover, labels, picks and relations (`drawRelations`) keep working.
- The influence ribbons (`updateRibbons`) still end on the nodes.
- Zooming out: the constellation already shrinks into the Earth's icon (`toEarth` in `frameStep`). Keep this, and if possible make the stars converge into the Earth.
- Remove `silhouette()` and anything it alone uses.

Context: Paride approved the flat icon look (the solar system morph, the bigger planets, the Earth replacing the body). He disliked the flat filled silhouette.

Rules: code in English, UI text only via i18n (`public/i18n/it.json`). No generic global CSS classes. New Material Symbols names go into the `icon_names` of `src/index.html`. Never commit.

Checks:
- `npx ng build` (Node from `src/frontend/.node-version` via nvm);
- `dotnet test` in `src/backend`;
- restart the API with `process-compose process restart api -U -u "${XDG_RUNTIME_DIR:-/tmp}/dendera-process-compose.sock"`;
- then ask Paride for a screenshot.
