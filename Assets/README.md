# Assets

[![Triflare Marketplace Version, downloads and license](https://marketplace.sdisk.us/api/v1/badge/@sandisk/assets)](https://marketplace.sdisk.us/@sandisk/assets)

Load, keep, replace and export sprites, costumes, sounds and whole projects.
Based on Lily's Asset Manager, with extra sprite keeping and project file blocks.

## Adding things

- `add sprite from URL [URL]`
- `add costume from URL [URL] named [NAME]`
- `add sound from URL [URL] named [NAME]`
- `load and replace this sprite from URL [URL]`
- `replace sprite [TARGET] from URL [URL]`

Replacing adds the new sprite first, then removes the old one, so a failed
download leaves the original sprite untouched.

## Keeping sprites

Kept sprites are stored in memory as sprite3 data. They survive project loads
and can be added back at any time.

- `keep sprite [TARGET]` / `keep this sprite`
- `remove kept sprite [NAME]` / `clear kept sprites`
- `kept sprites` reports the kept names as JSON
- `add kept sprite [NAME]` / `add all kept sprites`
- `save kept sprite [NAME] as file [FILENAME]`

## Sprites

- rename, delete and list sprites
- `sprite [TARGET] [EXPORT]` reports a sprite's name, data URI or JSON
- `save sprite [TARGET] as file [FILENAME]` exports a `.sprite3`

## Costumes and sounds

Add, rename, delete, reorder and inspect costumes and sounds. Attributes are
`index`, `dataURI`, `format`, `header`, `asset ID` and `md5`. Costume and sound
pickers work as dropdowns, and the index blocks use 1-based numbering.

## Project

- `open project from URL [URL]`
- `open project from URL [URL] keeping [MODE]` where mode is `nothing`,
  `this sprite`, `kept sprites` or `this sprite and kept sprites`
- `load project from [DATA] keeping [MODE]` accepts project JSON or a data URI
- `save project as file [FILENAME]` downloads a `.sb3`
- `project [EXPORT]` reports JSON, a data URI or base64
- `project [INFO]` reports sprite, costume, sound, target and extension counts
- `project JSON at [PATH]` reads a value from the project JSON

## Extensions

`load extension from URL [URL]` and `loaded extensions`.

## Build

    extend validate
    extend build
    extend dev
