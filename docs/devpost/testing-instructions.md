# Installation and testing instructions

Text for Devpost's testing field. It installs the production version of Handover and tries it on a small sample that the app makes for you. It can remove the sample again, except two Confluence pages and anything Jira does not let you delete. It takes about 15 minutes.

**Installation link:** [install Handover](https://developer.atlassian.com/console/install/2668b3ed-7b2c-48f9-8da0-f56cb001535b?signature=AYABeKX6bm4sUWJ8CLFgC4TpqHsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBfIqWLjBHwk%2BCPZGulhoIswAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDDnikCw65UzudePhAgIBEIA71pOePa5IhLTNJ385ti%2BdGHSaNlwoVjZtXJcus9rw3N1GnSEFqQPMsCa5ZPkx0xNZkCOiQMPa1a0qQwoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEsEv2S%2FjOTwKZvphzmHRSDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwqSlvCJH4wmM90akAgEQgDudb%2FYJFHov%2B4KpNQsjRM5Gt5Bbsj0nAlFnOkOZnwvEXo%2B8W%2B0FhMoxCkQpsEkUxQRZGR8%2B4t33dvQevQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd%2BIcuGaFko7eTEM76rg51AAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy0M9dOrXB3sgIBqiMCARCAOzfDpwfjgzs9AaKZX7nQ3H1Smji1ICkKM0QUTtPppoXY7ztxu6AVfPih6bj8QfjyyCpRejNfdTmM6NkDAgAAAAAMAAAQAAAAAAAAAAAAAAAAANclLst8RqzAwG6Oioojucb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLLxb64R9KF%2FVOF96aUM%2Fsc1pj%2FWXwBlEqICuKfPwIn3PFRc%2F2LX3T%2B58EbAWUxPqtQeJ6lbKGUTvTiU9bkz3hMGnE%3D&product=jira&product=confluence)

## You need

- An Atlassian Cloud site where you are a **site admin** and a **Jira admin** (Jira's Administer Jira permission), with **Jira** and **Confluence**. Jira Service Management is optional: it is only needed for step 8. The Codegeist demo sites qualify.
- At least one **other active person** on the site, to receive the handover. If you are alone, invite a second account first (Atlassian Administration, Directory, Users, Invite) and accept the invite from that account. They need access to Jira and Confluence, and Jira must allow them to be assigned work in the project below.
- In Jira, a **software project** where you can create work items. In Confluence, a **space** you can write to. A new site may have neither: create a Scrum or Kanban project in Jira and a space in Confluence first. The sample is made there. In the project you need to be able to manage components and to create, edit, assign and delete work items, and Jira's **Make bulk changes** permission. Handover moves things with your permissions, so without one of these the row says why it did not move.

## Install

1. Open the installation link above while signed in as a site admin. The page lists the permissions Handover asks for. Press **Get app**, choose your site, keep both **Jira** and **Confluence** ticked under "This app will be added to", and press **Install**. Each product takes about a minute and then says "Installation successful".
2. Handover needs both: it reads and writes Confluence pages, and Atlassian only lets it once it is installed in Confluence too. If you installed one product only, open the link again, choose the same site and install the other one.

## Try it

3. In Jira, open **Settings** (the gear), **Marketplace apps**, then **Handover** under **Apps** in the left menu. This is Get started. Under **1. Is this site ready?** each line says Ready or Check, with the reason. "Teamwork Graph answers" may say Check when it knows no team you are in: suggestions then use Jira and Confluence history only. "A service project exists" is optional.
4. Under **2. Where handover pages go**, choose a Confluence space and press **Save**.
5. Under **3. Try it on yourself**, press **Create sample** and wait about half a minute. It makes, owned by you: a component, 6 work items labelled `handover-sample`, a filter and a dashboard in your software project, 2 pages in the chosen space, and the request "Offboarding: (your name) (handover-sample-…)" if you have a service project. The part in the last brackets is a reference, so Handover can tell its own objects from yours. If something of yours already has one of the sample's names, the sample's own gets the reference after its name too.
6. In Jira's left sidebar open **Apps**, then **Handover**. Under **Who is leaving?** pick yourself and press **Start a handover**. Handover scans what you own and suggests a successor for each item, with the reason. Wait until the Jira, Confluence and Service Management tabs show their counts.
   - The plan lists what the scan found that you own on the site, including work unrelated to the sample. Press **Include sample rows only** before submitting. It includes the rows matching the sample’s recorded object IDs, even if renamed, and excludes the other rows across all product tabs and pages. Check its included, excluded and changed counts, then review the remaining included rows. The button appears only while the plan is editable and contains recorded sample rows.
   - Under **Default successor**, pick the other person, untick **Only rows without a choice** and press **Use for these rows**. You can still change any row's **Successor** and add a **Note**.
7. Press **Submit for approval**. As a Jira admin you are also the approver: Handover checks every item again as you and says what changed since the scan. Press **Approve and start applying** and keep the tab open and in front until the **Applied** box shows. Handover writes the Confluence handover page first, then moves leads, filters, dashboards, work items and pages. If the page cannot be written, the plan says so and the moves still go ahead. Press **Open the handover page** to see the record: one section per successor with up to 100 links each, and a "Still needs a human" checklist. Dashboard links use inline Smart Links so Jira supplies the name for readers with access. Filters and components use descriptive links with IDs (and the component’s project key), keeping names out of page storage.
8. Optional, with Jira Service Management. Do this between steps 6 and 7, so the handover is linked to the offboarding request before it is applied:
   - Open the request "Offboarding: (your name) (handover-sample-…)" from the service project's queue and press **Handover** in the row of app buttons under its summary.
   - Pick yourself under **Who is leaving?** and press **Start a handover**. Your open handover is linked to this request; no second one is made.
   - After step 7, press **Refresh** in the panel. It shows the handover as Done with **Open the handover page**. If you are an agent in that service project, the page link is on the request as an internal note, seen only by agents.
9. When done, go back to Get started and press **Remove sample**. It deletes the request, the work items, the filter and the component. Anything Jira does not let you delete is left in place and named in Get started, with who can delete it. If making part of the sample was interrupted and Handover cannot prove what it made, Get started names that too and leaves it alone. The two sample pages stay in Confluence for you to delete. Jira lets only a dashboard's owner delete it: the sample dashboard now belongs to the person you handed it to, so it is left and they can delete it from their Dashboards page.

## What Handover changes

Applying a handover changes only the items you include and approve: project and component leads, filter and dashboard owners, work item assignees and page owners. It changes them as you, after you approve, and logs each change. It also writes the handover page in Confluence and, on a linked Jira Service Management request, adds the internal note with the page link. It never deactivates or deletes anyone.

The sample is separate. **Create sample** makes the objects listed in step 5, including the request, and **Remove sample** deletes them as described in step 9.

## Your data

Handover keeps its records in its own Forge SQL database hosted by Atlassian and sends nothing outside Atlassian. Details: [privacy policy](https://gist.github.com/SUMMERxKx/7e16d59488bfe5d0be83e82de4969946).

## If something does not work

- "Confluence is connected" says Check, or a screen says "Handover is not installed in this product on this site": install Handover in Confluence too (step 2).
- "Only Jira admins can use Get started": sign in as a Jira admin.
- "Someone changed it at the same moment": another change to the same plan was still being saved. Wait a minute, reload the plan and try again.
- "Handover could not list these items": Jira or Confluence did not answer. Press **Try again**.
- A row's Status says why it cannot move (for example the successor cannot be assigned work in that project). Fix it or untick Include, then carry on.
