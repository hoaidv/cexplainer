# Market

How cexplainer compares with other products, as of 30 December 2026.

**In short.** Agent-written tours inside the editor are common now. Studying the code first, then suggesting views and concerns about *this* code and asking the reader to choose, was not found anywhere else.

**How sure this is.** Most of it comes from search summaries of product pages and READMEs. Most pages could not be opened, and no product was tried. "Not found" means the search did not show it, not that it does not exist. Check a claim before repeating it in public.

## Who else is there

| Group | Products | What it means for us |
|---|---|---|
| **Agent-written tours in VS Code** | [Intraview](https://marketplace.visualstudio.com/items?itemName=Intraview.intraview), [Agent Walkthrough](https://github.com/mepolabs/agent-walkthrough), [Agent Tour](https://github.com/SuryanshBVerma/agent-tour), [Agent CodeWalk](https://marketplace.visualstudio.com/items?itemName=agent-codewalk.agent-codewalk), [Ariadne](https://marketplace.visualstudio.com/items?itemName=jhhtaylor.ariadne), [VibeTour](https://marketplace.visualstudio.com/items?itemName=vibetour.vibe-tour) | Almost the same product shape |
| **Pull request walkthroughs** | [CodeRabbit Explain](https://docs.coderabbit.ai/change-stack), [Graphite Code Tours](https://graphite.com/blog/code-tours), [Devin Review](https://docs.devin.ai/work-with-devin/devin-review) | The strongest threat: they are already where approval happens |
| **Built into an editor** | [Android Studio walkthrough](https://developer.android.com/blog/posts/ai-agents-android-studio-integration), [Codemaps](https://docs.devin.ai/desktop/codemaps) in Devin Desktop, formerly Windsurf | Nothing extra to install |
| **Skills that write CodeTour files** | [GitHub's code-tour](https://github.com/github/awesome-copilot/blob/main/skills/code-tour/SKILL.md), [review-tour](https://github.com/Arturblum/skills) | Free, and they use Microsoft's existing player |
| **Quizzes about a change** | [PR Quiz](https://github.com/marketplace/actions/pr-quiz), [SlopBlock](https://slopblock.pro/) | The same problem, but they test the reader instead of explaining |

## How our ideas compare

| Our idea | Elsewhere | Verdict |
|---|---|---|
| Study the code, suggest views and concerns about it, and ask | GitHub's skill infers the reader type and asks only what it cannot infer. review-tour asks for scope and a depth from 1 to 3. Neither was seen to suggest what is worth asking about | **Distinctive** |
| Principle flow: the idea behind the code | Not found | **Distinctive** |
| Show the old design, not only the old lines | Agent CodeWalk has before/after comparisons. No diagrams of the old system found | **Partly distinctive** |
| List what the tour leaves out, with reasons | Agent Walkthrough marks uncovered lines. No reasons found | Slight edge |
| Diagrams beside the code | CodeRabbit draws them per layer, only where they add value. Codemaps has them too | Common |
| Mark tours the code has left behind | Intraview, Agent Tour, CodeRabbit, review-tour | Common |
| Send comments back to the agent | Agent Walkthrough, Intraview, Antigravity | Others have it. We [chose not to](product.md#what-it-is-not) |
| Live tours (planned) | [codewalk by erstaples](https://github.com/erstaples/codewalk) lets the agent drive the editor while it narrates | Already exists |
| JetBrains (planned) | [JetBrains Air](https://www.jetbrains.com/help/idea/air-in-jetbrains-ides.html) summarizes what an agent changed. No step-by-step tour found | **Open for now** |

## Is there demand?

- **The problem is real.** In a study of teams that build software agents, some [accepted code before they could explain it](https://arxiv.org/pdf/2607.10856), and review could not keep pace.
- **Walkthroughs are a wanted answer.** A [design study with JetBrains](https://arxiv.org/html/2606.01969v1) names a walk-through as one of seven building blocks for reviewing agent-written changes. About 63% of 43 people surveyed expected less review effort. That is an expectation about a prototype, not a measured result.
- **Small standalone tools show little traction.** Intraview had about 1,400 installs in an old snapshot. Ariadne had 1.
- **AI-only tours may not teach enough.** Learners scored [83% with expert-guided tours and 57% with AI-only ones](https://bilsen.cs.bilkent.edu.tr/publications/), according to a summary of the Lacy paper. It tested guidance by an expert, not questions to the reader.

## What follows

1. **Lead with the gap, not with the tour.** The tour is what everyone has.
2. **Make it easy to try.** The closest rivals can be installed from the VS Code Marketplace. cexplainer is a manual download without a license.
3. **Test whether asking first helps.** It is our main claim, and nobody has shown it, including us.
4. **Consider JetBrains before live tours.** It looks less crowded.
5. **Stay out of pull request pages.** The better place is before the pull request, when someone reviews their own agent's work, or takes over code.

**The biggest risk:** asking first lives in a skill file, so it is easy to copy. What could last is better explanations, proof that they work, and knowing what each reader cares about.
