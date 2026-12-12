# Installation and testing instructions

Text for Devpost's testing field. It installs the production version of Handover and tries it on a small sample that the app makes for you and removes again.

**Installation link:** added here once sharing is turned on in the developer console.

## You need

- An Atlassian Cloud site where you are a **site admin**, with **Jira** and **Confluence**. Jira Service Management is optional: it is only needed for step 9. The Codegeist demo sites qualify.
- At least one **other active person** on the site, to receive the handover. If you are alone, invite a second account first (Atlassian Administration, Directory, Users, Invite).
- In Jira, a **software project** where you can create work items. In Confluence, a **space** you can write to. A new site may have neither: create a Scrum or Kanban project in Jira and a space in Confluence first. The sample is made there.

## Install

1. Open the installation link above while signed in as a site admin. Choose your site, choose **Jira**, review the permissions Handover asks for and confirm the install.
2. Open the installation link again. Choose the same site and **Confluence**, and confirm. Handover reads and writes Confluence pages, and Atlassian only lets it do that once it is installed in Confluence too.
3. The first time you open a Handover screen, Atlassian may ask you to let the app act as you. Press **Allow access** and accept. Handover makes every change as you, never as the app.

## Try it

4. In Jira, open **Settings** (the gear), **Apps**, then **Get started** under Handover in the left menu. Under **1. Is this site ready?** each line says Ready or Check, with the reason. "Teamwork Graph answers" may say Check on a site without Teamwork Graph: suggestions then use Jira and Confluence history only. "A service project exists" is optional.
5. Under **2. Where handover pages go**, choose a Confluence space and press **Save**.
6. Under **3. Try it on yourself**, press **Create sample** and wait. It makes, owned by you: a component, 6 work items labelled `handover-sample`, a filter and a dashboard in your software project, 2 pages in the chosen space, and an offboarding request if you have a service project.
7. In Jira's top menu open **Apps**, then **Handover**. Under **Who is leaving?** pick yourself and press **Start a handover**. Handover scans what you own and suggests a successor for each item, with the reason. Wait until the Jira and Confluence tabs show their counts.
   - The plan lists everything you own on the site, not only the sample. On a site you already use, untick **Include** on every row that is not part of the sample. Sample items start with "Sample" or carry the `handover-sample` label.
   - Under **Default successor**, pick the other person, untick **Only rows without a choice** and press **Use for these rows**. You can still change any row's **Successor** and add a **Note**.
8. Press **Submit for approval**. As a Jira admin you are also the approver: Handover checks every item again as you and says what changed since the scan. Press **Approve and start applying** and keep the tab open and in front until the **Applied** box shows. Handover writes the Confluence handover page first, then moves leads, filters, dashboards, work items and pages. Press **Open the handover page** to see the record: one section per successor, and a "Still needs a human" checklist.
9. Optional, with Jira Service Management: open the request "Offboarding: (your name)" from the service project's queue, press **Handover** in the row of app buttons under its summary, and see the handover's stage and the page link. If you are an agent in that service project, the page link is on the request as an internal comment.
10. When done, go back to **Get started** and press **Remove sample**. It deletes what the sample made. The two sample pages stay in Confluence for you to delete.

## What Handover changes

Only the items you include and approve: project and component leads, filter and dashboard owners, work item assignees and page owners. It changes them as you, after you approve, and logs each change. It never deactivates or deletes anyone, and on Jira Service Management it only adds the internal comment with the page link.

## Your data

Handover keeps its records in its own Forge SQL database hosted by Atlassian and sends nothing outside Atlassian. Details: [privacy policy](https://gist.github.com/SUMMERxKx/7e16d59488bfe5d0be83e82de4969946).

## If something does not work

- "Handover is not installed in this product on this site": do step 2.
- "Only Jira admins can use Get started": sign in as a Jira admin.
- A row's Status says why it cannot move (for example the successor cannot be assigned work in that project). Fix it or untick Include, then carry on.
