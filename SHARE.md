# Save Recipe: the iPhone share menu

One Shortcut saves recipes from websites, screenshots and photos. The owner builds it once and shares its link.
Everyone else gets it from the app: **Settings → Shortcuts → Add**, then **Finish**.

Button names can differ slightly between iOS versions.

## 1. Build the Shortcut (owner, once)

**It must be named exactly `Save Recipe`**, because the Finish button looks for that name. Your older "Save to Dinner" and "Scan to Dinner" can stay until this one works.

**Check every blue bubble as you go.** Shortcuts fills in the last result by itself, and it’s often the wrong one. Tap it, clear it, and pick the one named here.

**Start**

1. In **Shortcuts**, tap **+** and name it **Save Recipe**.
2. Tap **ⓘ** and turn on **Show in Share Sheet**.
3. In the "Receive…" line at the top, leave only **Images**, **Text** and **URLs** on (**Apps** is often on too).
4. Add a **Text** action. Put only the **Shortcut Input** variable in it.

**Keep the name and PIN that the app sends**

5. Add **If**: the **Text** from step 4, **contains**, `dinner-setup`.
6. Inside the If, add:
   1. **Save File**, saving the **Text** from step 4. Turn **Ask Where to Save** off, choose the **Shortcuts** folder, set the path to `dinner-setup.txt`, and turn **Overwrite If File Exists** on. It has to end in `.txt`: iPhone saves text that way whatever you type, and step 8 then can’t find it.
   2. **Show Notification**: `You’re all set. Share a recipe to try it.` Clear any **Saved File** bubble, since that file holds the PIN.
   3. **Stop This Shortcut**
7. Delete **Otherwise** if it was added. Everything from here on goes after **End If**.

**Read them back**

8. **Get File from Folder**: the **Shortcuts** folder, path `dinner-setup.txt`. If it says "Get file from **If Result**", clear that and choose the folder, or you’ll get "Invalid file path". Turn **Error If Not Found** off.
9. **If** that **File** **does not have any value**: **Show Notification** `Open What’s For Dinner, go to Settings, and tap Finish first.`, then **Stop This Shortcut**. **End If**.
10. **Get Text from Input**, using the **File** from step 8, then **Get Dictionary from Input**, using that new **Text**.
11. **Get Dictionary Value** for `pin`, then another for `name`, both from that **Dictionary** (the second one tends to pick "Dictionary Value" instead).

**Get any pictures ready**

12. **If** the **Text** from step 4 **does not contain** `http` (lowercase: autocorrect likes to make it "Http"). Inside it, in order:
    1. **Get Images from Input**, using **Shortcut Input**
    2. **Repeat with Each**, going through those **Images**
    3. Inside the repeat: **Resize Image**, using **Repeat Item**, width **1200**, height **Auto**
    4. Inside the repeat: **Convert Image**, to **JPEG**
    5. Inside the repeat: **Base64 Encode**, with **Line Breaks** set to **None**
    6. After **End Repeat**: **Combine Text**, using **Repeat Results**, separator **Custom**, and type `|`
13. **End If**

**Send it**

14. **Get Contents of URL**: `https://whats-for-dinner-api.caffiend.workers.dev/api/share`
    Set **Method** to **POST** and **Request Body** to **JSON**, then add four **Text** fields. Their names must be all lowercase:

    | Key | Value |
    |-----|-------|
    | `pin` | the Dictionary Value for `pin` |
    | `name` | the Dictionary Value for `name` |
    | `text` | the **Text** from step 4 (not the one from step 10) |
    | `photos` | the **Combined Text** from step 12 |

    `photos` is empty for a link. When it has pictures, the server uses those and ignores `text`.
15. **Get Text from Input**, using **Contents of URL**. Then **If** that new **Text** **does not contain** `in the app` (all lowercase). Only the message for a saved recipe has those words.
16. Inside the If: **Show Notification**, with the **Contents of URL** variable. Then **End If**, with no **Otherwise**.

So the Shortcut only speaks up when nothing was saved. When it works, the app's own notification says so, for anyone who has those turned on.

## 2. Put it in the app (owner, once)

1. **Check that your PIN and name aren't typed anywhere in the Shortcut.** The link is public.
2. Share the Shortcut and choose **Copy iCloud Link**.
3. In `js/config.js`, put the link between the quotes of `SHORTCUT = ''`, and bump `VERSION` in `sw.js`.

The Settings section stays hidden until the link is there. If you change the Shortcut later, share it again and put in the new link: the old link keeps the old version.

## 3. Try it before telling anyone

On your phone, then on one that has never had it:

- [ ] Settings → **Add**, then **Finish**: "You’re all set" appears
- [ ] A recipe website
- [ ] One screenshot
- [ ] Two or more screenshots of one recipe, picked together in Photos
- [ ] The recipes appear in the right group, under the right name

## Using it

- **A website:** Share, then **Save Recipe**.
- **A post or video:** open the full caption, take a screenshot, then share the screenshot to **Save Recipe**. Pick up to 8 in Photos for a long one.
- iPhone asks for permission the first few times. Choose **Always Allow**.
- Reading a screenshot can take up to 40 seconds. The app then notifies you, or the Shortcut says why nothing was saved.
- The recipe shows **Needs a check** until you tap **Looks right** or save an edit.
- **New name or PIN?** Settings → Shortcuts → **Update**.

To move it to the top of the menu, scroll to the bottom of the share menu, tap **Edit Actions**, and add it to Favorites.

The name and PIN are kept in `dinner-setup.txt`, in the Shortcuts folder of each person's own iCloud Drive, so iCloud Drive has to be on. The older pair of Shortcuts, with a PIN typed into each, still works. Don't share those.
