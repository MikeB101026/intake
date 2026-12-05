# Deploying backend v11

Deploy `backend/Code.gs` as one Apps Script version, then point all three existing web app deployments at that same version. This guide contains no access codes or other secret values.

## Deploy

1. Open `script.google.com` → **My projects** → **700 Islands Intake backend**. Open **Deploy → Manage deployments** and confirm the project lists the three existing web app deployments. Use those deployments; do not create a fourth address.
2. Open `Code.gs`, replace its contents with this repository's `backend/Code.gs`, and save.
3. In **Deploy → Manage deployments**, edit the first deployment, choose **New version**, and deploy. Record the version number Apps Script assigns.
4. Edit each of the other two deployments and select that exact version number. Do not choose **New version** again. The three deployments must show the same version number and their existing `/exec` addresses remain unchanged.

## Check all three addresses

Open each existing `/exec` address in a browser. Each must return JSON containing `"ok":true` and `"v":11`. Compare all three; a single old version means that deployment still needs editing. Deploy the backend before the v40 app so existing v39 phones keep their legacy photo-upload behavior while the new app turns on exact Drive-ID confirmation after its ping refreshes the cached version. Then open the app's Settings and save the existing connection. It should report backend v11.

Keep a local record of the Apps Script version number and which three deployments were updated. Do not copy access codes into the record.

## Roll back

In **Deploy → Manage deployments**, edit each of the same three deployments and select the prior known-good version from its Version menu. Deploy each edit, then open all three existing `/exec` addresses and confirm they report the prior version. Keep all three on the same version during rollback.
