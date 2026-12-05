# Volumio-media_tag_manager_classic
Media Tag Manager voor Volumio

# Media Tag Manager: edit the tags of your NAS and USB music from a browser

**Media Tag Manager** is a Volumio plugin (type: user interface) to browse the music on your NAS shares and USB drives and edit its tags, cover art and file names. It runs its own small web page on your Volumio device (port **3456**) and you use it in a browser tab: it is not part of Volumio's own screens.

Built for Volumio 4 (Debian Bookworm) and used on a Raspberry Pi 4. It is a classic plugin without the plugin SDK, so it is not in the plugin store: you install it by hand (see below). Volumio shows its usual warning for unverified plugins.

## What it can do

- Browse `/mnt/NAS` and `/media` (configurable) and show the tags of every audio file in a table.
- Edit title, artist, album, album artist, composer, genre, date, track, disc and comment, for one file or for many at once.
- Show, replace and remove cover art.
- **Load everything in a folder** (for example all of AC/DC) with one click, with a header row per album to select a whole album at once.
- Batch tools: clean up whitespace, number tracks, find and replace, file name to tags, tags to file name.
- A **preview in the list itself** before anything is written: a green row under every track that will change, with the differences marked.
- Undo for the last 30 changes (tags and renames).
- Look up albums online on **MusicBrainz**, **Deezer** or **Discogs** and apply the result (titles, artists, album, date, track and disc numbers, genre, cover) to your files.
- Resizable columns that are remembered, also after a reboot.
- The page follows the Volumio interface you use: **Manifest, Contemporary, Classic or Nova**.
- Volumio mounts network drives read-only. The plugin can **switch a drive to read-write while you edit and back to read-only afterwards**, also on shutdown and reboot.

Editable formats: MP3, FLAC, Ogg Vorbis/Opus and M4A/MP4. Other formats (WAV, DSF, WMA, ...) are listed but cannot be edited.

## Requirements

- Volumio 4.
- An internet connection during installation (the installer adds the Debian package `python3-mutagen`, which does the tag reading and writing) and for online lookups.
- Your music in the folders you set in the plugin settings (default `/mnt/NAS,/media`).

## Installation

Link to the download: **<paste the link to media_tag_manager_classic.zip here>**

1. Copy the zip to your Volumio device, for example with `scp`, and log in with SSH.
2. Run these commands (install `unzip` first with `sudo apt-get install -y unzip` if it is missing):

```
cd ~
unzip -o media_tag_manager_classic.zip
cp -r media_tag_manager_classic mtm_install
cd mtm_install
volumio plugin install
cd ~
sudo systemctl restart volumio
```

   Answer **Yes** to the warning. Install from a copy and leave the folder afterwards: the installer replaces the folder you are in, and your shell would be left in a folder that no longer exists.
3. After Volumio is back (about a minute), open **Settings > Plugins > Installed plugins** and switch **Media Tag Manager** on.
4. Open the plugin's settings page and press **Save** once. Then press **Open the tag manager in a new tab**, or browse to `http://<ip of your Volumio>:3456`.

Check that the tag reader is installed:

```
python3 -c "import mutagen; print(mutagen.version_string)"
```

If that fails, run `sudo apt-get install -y python3-mutagen` and restart the plugin.

**Updating:** repeat the same steps with the new zip and restart Volumio. Volumio keeps the old plugin code loaded until it restarts, so skipping the restart gives a new page with an old server (for example "Not found" messages). Press Ctrl+Shift+R in the browser afterwards.

**Removing:** uninstall it under Settings > Plugins. The Debian package `python3-mutagen` stays installed.

How to use it: see the next post.

# Media Tag Manager: using the editor

## The screen

- **Header:** the path you are in (click any part to go back up), a line that says which look is used, a green **Read-write** chip while a drive is switched on, and the buttons **Reset columns**, **Undo last change** and **Rescan library**.
- **Left:** the editor panel: tag form, cover art, online lookup and tools.
- **Right:** the folder buttons and the list of tracks.
- A banner appears above the list when something about the drive needs your attention (for example a read-only drive).

## Browsing

Start at **Storage**: your music folders appear as buttons. Click a folder to open it, use **Up** or the path in the header to go back.

**Load everything in a folder.** Next to every folder button is a **⤓** button, and every folder view has **⤓ Load everything in this folder**. The list then shows all tracks in that folder and in all folders below it, with a **Folder** column and a header row for every album. The tracks appear at once and their tags are loaded in batches of 100, with a progress bar and a **Stop loading** button. At most 5000 tracks are shown; open a sub-folder to see the rest. Hidden folders and linked folders are skipped. **Only this folder** goes back to the normal view, **Collapse all** / **Expand all** hide or show the tracks of every album.

The list has its own scrollbars (vertical and horizontal) at the edge of its frame.

## Selecting tracks

- Click a row to select one track. **Shift-click** selects a range, **Ctrl/Cmd-click** adds or removes one track. The checkbox in the header selects all.
- In a folder tree, the **album header row** has a checkbox: tick it to add the whole album to the selection (tick several albums to add them up). Click the **album name** to select only that album (Ctrl/Cmd-click adds it). The arrow hides or shows its tracks. The header shows how many tracks are selected.
- Files in formats that cannot be edited are greyed out and cannot be selected.

## Editing tags

Select one or more tracks and use the form on the left:

- A field shows the common value, or **‹ different values ›** when the selected tracks differ.
- Only the fields you touch are saved. Empty a field to clear that tag.
- Track and disc can be `3` or `3/12`.
- Press **Save changes**. **Reset** throws your edits away.

## Cover art

Choose a JPEG or PNG (up to 8 MB) and press **Set cover**, or press **Remove cover**. It applies to every selected track (MP3, FLAC and M4A).

## Tools

Every tool shows a **preview first**; nothing is written until you press **Apply**.

| Tool | What it does |
| --- | --- |
| Clean up whitespace | Trims spaces and collapses repeated spaces in every tag |
| Number tracks in list order | Numbers the selected tracks from the number you give (optionally as `n/total`). It follows the order of the list, so select **one album at a time** |
| Find and replace | In one tag, with an optional regular expression |
| File name → tags | Fills tags from the file name with a pattern such as `%tracknumber - %title`. Placeholders: `%title %artist %album %albumartist %tracknumber %discnumber %date %genre %composer %comment`, and `%ignore` to skip a part |
| Tags → file name | Renames the files from their tags with the same placeholders. Track and disc numbers get two digits, the extension is kept, and a name that is empty, double or already taken is refused |

## The preview

After **Preview**, a **green row** appears under every track that would change, in the same columns, with the new value: the added part is highlighted and the removed part is struck through. A track that cannot be changed (for example no match on the album) gets a yellow row with the reason. The panel shows a summary with **Apply** and **Cancel** at its bottom. Selecting something else or opening another folder ends the preview.

## Undo

**Undo last change** restores the previous tags and file names of the last 30 changes. Cover art is not restored. The drive must be writable for an undo.

## Online lookup: MusicBrainz, Deezer, Discogs

Open **Find the album and tag all selected tracks** in the left panel.

1. Choose the **Source**. MusicBrainz is the default; Deezer and Discogs are optional (see post 3).
2. Artist and album are filled in from your tags. Press **Search releases**.
3. Pick the release. You get the preview in the list.
4. Choose what to apply: titles, track artists, album + album artist + date, track and disc numbers, genre (off by default) and cover art.
5. Press **Apply**.

The selected files are matched to the tracks of the release by title first, then by track (and disc) number, then by order when both have the same number of tracks. Files without a match are left alone and marked. For the best result, select exactly the tracks of one release.

**Look up a single track (MusicBrainz)** fills the form fields for one selected track; check them and press **Save changes**.

The services limit how fast they can be asked. When one is busy the plugin waits and tries again by itself (a search can then take a few seconds), and if it still fails you get buttons to search the other sources instead. Titles and artist names are written the way each service spells them, so always look at the preview.

## Columns

Drag the edge of a column header to resize it, or use the arrow keys on the focused handle (Shift for bigger steps). Double-click resets one column, **Reset columns** resets all. The widths are stored on the device, so they survive a reboot and are the same in every browser.

# Media Tag Manager: settings, read-only drives, look and troubleshooting

## Settings

Open **Settings > Plugins > Installed plugins**, press the cog of Media Tag Manager and press **Save** after a change. Changing the port or the music folders restarts the web page by itself.

| Setting | Default | What it does |
| --- | --- | --- |
| Open the tag manager in a new tab (button) | | Opens the web page |
| Web interface port | 3456 | Port of the web page (1024 to 65535) |
| Music folders | `/mnt/NAS,/media` | Comma-separated folders the tag manager may browse and edit. Nothing outside them can be reached |
| Read-only mode | off | Browse only: every change is blocked |
| Update the Volumio music library after changes | on | 8 seconds after a change the plugin asks Volumio to rescan its library. On a big library that can take a while: switch it off and use the button below when you are done |
| Switch read-only drives to read-write while editing | on | See the next section |
| Back to read-only after (minutes) | 5 | Idle time before a drive is switched back. `0` = only when the plugin stops or Volumio shuts down or reboots |
| Look of the tag manager | Follow Volumio | Follow Volumio, Manifest, Contemporary, Classic, Nova, Light, or Follow browser / device |
| Accent colour (optional) | empty | Overrides the accent, as `84,198,136` or `#54c688` |
| MusicBrainz contact (optional) | empty | Your email address or a web page. MusicBrainz asks every application to identify itself; it is sent to MusicBrainz only, in the User-Agent header, and helps when MusicBrainz is busy |
| Deezer as an extra source | on | Adds Deezer to the lookup sources. No account needed |
| Discogs access token (optional) | empty | Adds Discogs. Create a free token on discogs.com under Settings > Developers > Generate new token |
| Rescan music library now (button) | | Asks Volumio to rescan its music library |

## Read-only drives

Volumio mounts network drives **read-only**, so writing tags normally fails with `[Errno 30] Read-only file system`. The plugin handles this for you:

- When you save, rename or undo on a read-only drive, it switches that drive to **read-write** (`mount -o remount,rw`). This works for USB drives and usually for NAS shares.
- If a network share refuses that, the plugin makes a **second read-write mount** at `/mnt/tagmanager/<name>`. It uses the user name of the existing mount and the password from Volumio's own settings (through a temporary credentials file that is deleted straight away). You keep seeing the usual paths in the page.
- The drive is switched **back to read-only** after the idle time in the settings, when you press **Back to read-only** in the page header, when the plugin stops or restarts, and when Volumio **shuts down or reboots** (after a `sync`). Anything left over after a crash is undone at the next start.
- Only real drives inside your music folders are touched, never system mounts. The plugin uses `sudo` for the mount commands.
- With the switch off, a banner offers **Switch to read-write now** instead.
- If switching fails, the message says why. The manual alternative: **Settings > Sources**, edit the drive, open the advanced options and replace `ro` with `rw` in the options field.
- Also make sure the NAS account that Volumio uses has **write permission** on the share, otherwise you get "Permission denied".

## The look

The page follows the Volumio interface that is switched on. It reads `/data/active_volumio_ui`, with a few fallbacks. The top of the page shows which look is used and how it was found. The colours of Manifest, Contemporary and Classic come from Volumio's own style sheets, the dark colours of Nova were measured from Nova itself, and the light colours of Nova are an approximation. You can pick a look by hand in the settings.

## Online sources and their limits

| Source | Account | Notes |
| --- | --- | --- |
| MusicBrainz | none | Open database with the best structured data. It allows about one request per second per address and has a limit across all its users, so it sometimes answers "busy". The plugin waits and tries again up to four times, and remembers a search for ten minutes |
| Deezer | none | Mainstream releases; large cover; generous limits |
| Discogs | free token | Exact CD and vinyl releases, deluxe editions, genre and style. Needs the token also to download covers |

The Discogs token is stored on your device in the plugin's configuration and is only sent to Discogs.

## Safety

- **The page has no login.** Anybody on your network who can reach port 3456 can edit your tags and make the plugin switch your drives. Use **Read-only mode**, or keep the port on a trusted network.
- Tags are written **directly into your files**. Make a backup before mass edits. Undo restores the previous tag values and file names, not a copy of the file.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| The page does not open | Is the plugin switched on? Run `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3456/` (200 is good) and the `journalctl` command from the Feedback section. Is the port used by something else? |
| New buttons but "Not found" messages, or old behaviour after an update | Volumio keeps the old plugin code until it restarts: `sudo systemctl restart volumio`, then Ctrl+Shift+R in the browser |
| Tags are empty or saving fails | `python3 -c "import mutagen"` must work. If not: `sudo apt-get install -y python3-mutagen` |
| "Read-only file system" or "Permission denied" | See "Read-only drives". The `mount` command from the Feedback section shows `rw` or `ro` for your drive |
| The look is not the one Volumio uses | `cat /data/active_volumio_ui` and `curl -s http://localhost:3456/api/theme`. Or choose the look by hand |
| "MusicBrainz is busy" | Wait a minute, set your contact in the settings, or search Deezer or Discogs instead |
| Changes do not show in Volumio's own library | Volumio needs to rescan: keep the library setting on, or press **Rescan music library now** |
| Cover not set | JPEG or PNG only, and only MP3, FLAC and M4A. Discogs covers need the token |
| A file cannot be selected | Its format cannot be edited (only MP3, FLAC, Ogg/Opus, M4A/MP4) |

## Known limits

- At most 5000 tracks are shown when you load a whole folder tree.
- The refresh of Volumio's library depends on Volumio and can take a while on a big library.
- Deezer and Discogs lookups are new: reports are welcome.

## Feedback

Please tell me: your Volumio version (Settings > System), the interface you use (Manifest, Contemporary, Classic or Nova), the plugin version, what you did and the exact message you saw, plus the output of:

```
journalctl -u volumio -n 100 --no-pager | grep -i media_tag
curl -s http://localhost:3456/api/theme
cat /data/active_volumio_ui
mount | grep -E "NAS|media"
```

The plugin is free software under the MIT licence.
