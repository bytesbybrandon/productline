# productline

This repository holds eventline and the products built on it, as one npm workspace.

| Folder | What it holds |
| :--- | :--- |
| [products/eventline](./products/eventline/) | The eventline notation, the `eventline-axi` CLI, its site and its docs. Start with its [README](./products/eventline/README.md). |
| [products/archline](./products/archline/) | archline turns an eventline model and its non-functional requirements into an architecture you can trace. Its app is at https://bytesbybrandon.github.io/productline/archline/ and its CLI is the npm package `archline-axi`. Start with its [README](./products/archline/README.md). |
| [products/frontline](./products/frontline/) | frontline draws the screens an eventline model states as a wireframe and reports what the model leaves unsaid about them. Its CLI is the npm package `frontline-axi`, and its site is at https://bytesbybrandon.github.io/productline/frontline/, with the app at https://bytesbybrandon.github.io/productline/frontline/app/ and the docs at https://bytesbybrandon.github.io/productline/frontline/docs/. Start with its [README](./products/frontline/README.md). |
| [products/productline](./products/productline/) | productline is one app for an event model, its architecture and its screens. The project store here saves projects as eventline's model records; the app is at https://bytesbybrandon.github.io/productline/app/, and the npm package is not published yet. Start with its [README](./products/productline/README.md). |
| [packages/kernel](./packages/kernel/) | `@productline/kernel`, code the products share. Published to npm from 0.1.0, and pure so it can run in the browser. |
| [docs-site](./docs-site/) | The documentation site, built with Astro Starlight. It has its own lockfile and needs Node 22.23.4 or newer. |
| [scripts](./scripts/) | Scripts for the whole repository: assembling the GitHub Pages tree (productline's landing page at `/productline/`, eventline under `/productline/eventline/`, archline under `/productline/archline/`, frontline under `/productline/frontline/`, productline's app under `/productline/app/`) and checking its accessibility. |

Run `npm ci` and `npm test` at the root to install and test every workspace.
See [CONTRIBUTING.md](./CONTRIBUTING.md) to contribute.

## License

MIT. See [LICENSE](./LICENSE).

Exception: the modeling app served at `/productline/eventline/app/` ([`products/productline/app/`](./products/productline/app/)) and the files in [`products/eventline/site/app/`](./products/eventline/site/app/) are FSL-1.1-MIT. See [the app's LICENSE](./products/productline/app/LICENSE) and [the files' LICENSE](./products/eventline/site/app/LICENSE).

Exception: productline's landing page served at `/productline/`, its docs served at `/productline/docs/`, its app served at `/productline/app/`, archline's app served at `/productline/archline/` and frontline's pages served at `/productline/frontline/` ([`products/productline/app/`](./products/productline/app/)) are FSL-1.1-MIT. See [their LICENSE](./products/productline/app/LICENSE).

Exception: productline's project store ([`products/productline/`](./products/productline/)) is FSL-1.1-MIT. See [its LICENSE](./products/productline/LICENSE).

FSL-1.1-MIT lets anyone read, use and change the code for any purpose except a competing commercial product or service, and each version also becomes MIT two years after it is made available.
