# Save to Dinner: the iPhone share menu

Two Shortcuts, set up once on each phone. Do this after the update is deployed. You need your **group PIN**.
Button names can differ slightly between iOS versions.

## 1. For links: "Save to Dinner"

Works with recipe websites and TikTok.

1. Open the **Shortcuts** app and tap **+**. Name it **Save to Dinner**.
2. Tap the **ⓘ** (info) button and turn on **Show in Share Sheet**.
3. A "Receive…" line appears at the top. Tap the types and leave only **URLs** and **Text** on.
4. Add the action **Get Contents of URL**. For the URL, enter:
   `https://whats-for-dinner-api.caffiend.workers.dev/api/share`
5. Open that action's arrow. Set **Method** to **POST** and **Request Body** to **JSON**, then add three **Text** fields:

   | Key | Value |
   |-----|-------|
   | `pin` | your group PIN |
   | `name` | your name, exactly as it is in the app's Settings |
   | `text` | the **Shortcut Input** variable |

6. Add the action **Show Notification** and set its text to the **Contents of URL** variable.

## 2. For screenshots: "Scan to Dinner"

Works with Instagram captions, recipes shown in a video, cookbook pages and handwriting. Needs the AI key on the server.

1. Make another Shortcut named **Scan to Dinner**. Turn on **Show in Share Sheet** and leave only **Images** on.
2. Add these actions in order. Each one should use the result of the one before it:
   1. **Repeat with Each**, going through **Shortcut Input**
   2. Inside the repeat: **Resize Image**, using **Repeat Item**, width **1200**, height **Auto**
   3. Inside the repeat: **Convert Image**, to **JPEG**
   4. Inside the repeat: **Base64 Encode**, with **Line Breaks** set to **None**
   5. After **End Repeat**: **Combine Text**, using **Repeat Results**, separator **Custom**, and type `|`
3. Add **Get Contents of URL**, set up as in part 1, but with these fields:

   | Key | Value |
   |-----|-------|
   | `pin` | your group PIN |
   | `name` | your name, exactly as it is in the app's Settings |
   | `photos` | the **Combined Text** variable |

4. Add **Show Notification** with the **Contents of URL** variable.

## Using them

- **TikTok or a website:** Share, then **Save to Dinner**. In TikTok you may need **More** to see the full iPhone menu.
- **Instagram:** open the full caption, take a screenshot, then share the screenshot to **Scan to Dinner**. Pick up to 4 in Photos for a long one.
- The first time, iPhone asks to allow the connection. Choose **Always Allow**.
- Reading a screenshot can take up to 40 seconds. A message then says what was saved, or why nothing was.
- The recipe shows **Needs a check** until you tap **Looks right** or save an edit.

To move a Shortcut to the top of the menu, scroll to the bottom of the share menu, tap **Edit Actions**, and add it to Favorites.

Your PIN is inside the Shortcut. Don't send a copy to anyone outside your group.
