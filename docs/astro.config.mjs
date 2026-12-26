// @ts-check
import { defineConfig } from "astro/config"
import starlight from "@astrojs/starlight"
import starlightLinksValidator from "starlight-links-validator"

const googleAnalyticsId = "G-7E5V9J6VGY"

// GitHub Actions builds the published site, so local previews and builds aren't counted.
const isPublishedBuild = process.env.GITHUB_ACTIONS === "true"

export default defineConfig({
  site: "https://buildhaus.github.io",
  base: "/workbench",
  integrations: [
    starlight({
      title: "Workbench",
      plugins: [starlightLinksValidator()],
      customCss: ["./src/styles/custom.css"],
      head: isPublishedBuild
        ? [
            {
              tag: "script",
              attrs: {
                async: true,
                src: `https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`,
              },
            },
            {
              tag: "script",
              content: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${googleAnalyticsId}');`,
            },
          ]
        : [],
      components: {
        PageTitle: "./src/components/PageTitle.astro",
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
