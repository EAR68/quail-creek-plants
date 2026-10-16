# Later versions

This is a plan. These features are not in the app yet.

## Version 2

- Point the camera at a plant. The app compares it only with catalog plants near you.
- Custom walks.
- A spoken tour of the plants.

## Version 3

These need a server. This version does not have one.

- A neighbor can suggest a plant. Someone reviews it before it is added.
- Wildlife sightings on a heat map.
- A log of what someone noticed on a walk.

The plant list is loaded in `src/services/catalogSource.ts`. Saved plants go through `src/services/favoritesStore.ts`. A later version can replace those with a remote source. The screens already read the shared plant shape, so they would not need to be rewritten.
