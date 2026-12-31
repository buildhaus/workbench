// @ts-check
import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import starlightLinksValidator from "starlight-links-validator"

export default defineConfig({
  site: "https://workbench.buildhaus.ai",
  integrations: [
    starlight({
      title: "Workbench",
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/buildhaus/workbench" }],
      plugins: [starlightLinksValidator()],
      customCss: ["./src/styles/custom.css"],
      components: {
        Footer: "./src/components/Footer.astro",
        PageTitle: "./src/components/PageTitle.astro",
        Search: "./src/components/Search.astro",
        SiteTitle: "./src/components/SiteTitle.astro",
      },
      sidebar: [
        {
          label: "Start here",
          items: [
            { label: "What is Workbench", slug: "start-here/what-is-workbench" },
            { label: "Installation", slug: "start-here/installation" },
            { label: "Your first issue", slug: "start-here/first-issue" },
          ],
        },
        {
          label: "Using it",
          items: [
            { label: "The workflow", slug: "using-it/workflow" },
            { label: "Slash commands", slug: "using-it/slash-commands" },
            { label: "Agents", slug: "using-it/agents" },
            { label: "Reverting an issue", slug: "using-it/reverting-an-issue" },
            { label: "Syncing updates", slug: "using-it/syncing-updates" },
          ],
        },
        {
          label: "Configuring it",
          items: [
            { label: "Workflow steps", slug: "configuring-it/workflow-steps" },
            { label: "Review gates and rubrics", slug: "configuring-it/review-gates-and-rubrics" },
            { label: "Jev quality gate", slug: "configuring-it/jev-quality-gate" },
            { label: "GitHub Issues", slug: "configuring-it/github-issues" },
            { label: "Linear", slug: "configuring-it/linear" },
            { label: "ClickUp", slug: "configuring-it/clickup" },
            { label: "Jira", slug: "configuring-it/jira" },
          ],
        },
        {
          label: "Reference",
          items: [
            { label: "CLI commands", slug: "reference/cli-commands" },
            { label: "settings.yml", slug: "reference/settings-yml" },
            { label: "Troubleshooting", slug: "reference/troubleshooting" },
          ],
        },
      ],
    }),
  ],
})
