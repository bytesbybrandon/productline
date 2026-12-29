# Product

productline is one app for an [eventline](https://bytesbybrandon.github.io/productline/eventline/) event model, its architecture and its screens.
You write what the system does as text, and all three are drawn from the same words.
This folder also builds two apps that each do one side alone:

- **archline** turns the model into an architecture diagram that can be traced.
  You say how much traffic arrives, what must keep working and how it runs, each as a line of `.arch` text, and see what every line changed and why.
- **frontline** draws the screens the model states, and marks in red what no line covers.

## Who it is for

1. Engineers and architects deciding how a system should run
2. People who already write eventline and want to see what their model needs to run
3. Engineers who have an event model and no designer

## What it promises

- **Everything drawn has a reason.** It comes from the model or from a line of text, and in an architecture the Trace panel says which.
- **Same input, same diagram.** The engine is deterministic.
  No AI is involved.
- **Findings inform, they don't block.** Only text that can't be read is refused.
- **Your work stays with you.** Everything runs in the browser, without accounts or a server.
  A design leaves it only in a link or file you share.

## Status

Free, with no account.
Designs saved in archline may stop opening when the document version changes.

## Out of scope for now

Accounts, hosted storage, live collaboration, and a dark theme for archline and frontline.
