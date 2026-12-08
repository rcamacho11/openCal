# openCal docs

Short, plain docs for the people building openCal. Each one covers a single topic.

These files are also published as the [openCal wiki](https://github.com/rcamacho11/openCal/wiki). Edit them here, never on the wiki: `make wiki WIKI=../openCal.wiki` copies them into a clone of the wiki, which you then commit and push.

| Doc | What it covers |
|---|---|
| [purpose.md](purpose.md) | Why openCal exists, who it is for, what success looks like |
| [requirements.md](requirements.md) | Functional and non-functional requirements, by version |
| [plan.md](plan.md) | Roadmap, milestones and what is done |
| [build-plan.md](build-plan.md) | Version 1 build order: steps as branches, sub-steps as commits, a checkpoint per step |
| [repository.md](repository.md) | Issues, branches, commits and pull requests: names and formats |
| [tech-stack.md](tech-stack.md) | Languages, frameworks and libraries, and why |
| [devices.md](devices.md) | Hardware and platforms openCal runs on |
| [frontend.md](frontend.md) | Svelte app: views, state, theming, kiosk behavior |
| [backend.md](backend.md) | Python server: modules, sync, providers |
| [database.md](database.md) | SQLite schema and migrations |
| [api.md](api.md) | HTTP API between the screen and the server |
| [auth.md](auth.md) | Connecting calendar accounts, and who may change settings |
| [integrations.md](integrations.md) | Each calendar service: what works, how, and when |
| [security.md](security.md) | Secrets, threats and how we handle them |
| [ui-ux.md](ui-ux.md) | How we build (design first), overused patterns to avoid, design methodology, hex codes, type, icons, components, interaction, states |
| [design.md](design.md) | Figma file, foundations and the design process |
| [install.md](install.md) | Install guide for families: download the installer and make a card |
| [deployment.md](deployment.md) | Installing and updating on a Raspberry Pi |
| [testing.md](testing.md) | Test first for bugs, what we test and how |
| [decisions.md](decisions.md) | Log of decisions and the reasons behind them |
| [diagrams/](diagrams/) | draw.io source and PNG exports |

## Diagrams

All diagrams live in `diagrams/opencal.drawio`, with one page each:

1. ERD
2. UML classes
3. UML sequence (sync)
4. DFD level 0
5. DFD level 1
6. General flow
7. UML sequence (Proton sign-in)
8. UML sequence (edit an event)
9. UML sequence (search)
10. UML sequence (Wi-Fi setup)
11. UML sequence (import from a USB stick)
12. UML sequence (Outlook sign-in)
13. UML sequence (iCloud sign-in)
14. UML sequence (set location)
15. UML deployment (Raspberry Pi)
16. UML sequence (deploy and roll back)
17. UML sequence (SD card image and first boot)
18. UML sequence (make an SD card with the installer)
19. UML sequence (publish a release)

PNG exports are in `diagrams/export/`, and standalone XML for each diagram is in `diagrams/single/`.
