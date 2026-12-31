# eventline

Every system is a series of events.
eventline is a text notation for describing a system as commands, events and read models.
It draws on [Event Modeling](https://eventmodeling.org), event storming and Dynamic Consistency Boundaries.
`eventline-axi` reads a model, checks it and draws it.

Live site and demos: https://bytesbybrandon.github.io/productline/eventline/

## A decision in six lines

```text
user -> postTweet(content, media?) in UserTimeline(userId)
  on [user-authenticated(userId)]
  --[content.length > 280]--> [tweet-rejected]
  --[default]--> [
    tweet-created { userId, content, media, createdAt: clock.wall() }
  ]
```

A command is what someone asks for.
`on [...]` lists the facts it needs.
Each `--[guard]-->` line is a branch, and `default` is the happy path.
`in UserTimeline(userId)` names the consistency boundary the decision runs in.
Events are what happened, and they are all that is stored.

## Try it

```bash
npx -y eventline-axi --help
```

Requires Node.js 22.13 or later.

The CLI reads a `.dsl` file, so start with one of the examples.
From a clone of this repo:

```bash
npm install
cd products/eventline
node bin/eventline-axi examples/twitter-pure.dsl
```

Without a clone, download the example from the site:

```bash
curl -O https://bytesbybrandon.github.io/productline/eventline/twitter-pure.dsl
npx -y eventline-axi twitter-pure.dsl
```

## What you can do with a model

| Goal | Command |
| :--- | :--- |
| See what is in it | `eventline-axi commands|events|readmodels|policies <file>` |
| Find mistakes | `eventline-axi validate <file>` |
| Get hints drawn from Event Modeling | `eventline-axi validate <file> --profile eventmodeling` |
| Get eventline's own opinions too | `eventline-axi validate <file> --profile opinionated` |
| See what depends on what | `eventline-axi deps <file> <name>` |
| Draw it | `eventline-axi diagram eventmodel <file> -o board.svg` |
| Draw everything | `eventline-axi diagrams <file> -o diagrams` |
| Link the diagrams to each other | `eventline-axi diagrams <file> --links` |

Diagram types, formats and what each one is derived from are in [EVENTLINE-AXI.md](./EVENTLINE-AXI.md).
Every validation rule, with why it exists and how to fix it, is in [docs/RULES.md](./docs/RULES.md).
To use eventline as a library, including the entries `eventline-axi/parser`, which parses without the rules and the drawing, and `eventline-axi/check`, which parses and checks, see [Use as a library](./EVENTLINE-AXI.md#use-as-a-library).

You can also write a model in the browser: the [eventline app](https://bytesbybrandon.github.io/productline/eventline/app/) runs the same parser, checks and diagrams, saves your models in the browser, has a practice mode, and shares a model as a link.
There, "Use your AI" copies your model with a task and a short guide to the language, to paste into the AI you use, and takes the answer back after showing you what would change.

Two other products read the same model: [archline](https://bytesbybrandon.github.io/productline/archline/) turns it into an architecture, and [frontline](https://bytesbybrandon.github.io/productline/frontline/) draws its screens and reports what the model leaves unsaid about them.
[productline](https://bytesbybrandon.github.io/productline/) is one app for the model, its architecture and its screens.

## Learn the notation

- [The documentation site](https://bytesbybrandon.github.io/productline/eventline/docs/) has all of this with search.
- [docs/README.md](./docs/README.md) is the map: which document to read first for your goal.
- [docs/LANGUAGE.md](./docs/LANGUAGE.md) is the full reference.
- [docs/EXAMPLES.md](./docs/EXAMPLES.md) has two worked models, a rate limiter and a payment webhook.
- [docs/GLOSSARY.md](./docs/GLOSSARY.md) defines every term.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

MIT. See [LICENSE](./LICENSE).

Exception: the modeling app served at `/productline/eventline/app/` ([`products/productline/app/`](../productline/app/)) and the files in [`site/app/`](./site/app/) are FSL-1.1-MIT. See [the app's LICENSE](../productline/app/LICENSE) and [the files' LICENSE](./site/app/LICENSE).
FSL-1.1-MIT lets anyone read, use and change the code for any purpose except a competing commercial product or service, and each version also becomes MIT two years after it is made available.
