[Roomba+ Card](../../README.md) › [Documentation](../README.md) › Languages

# Languages

**Applies to:** all robots.

The card speaks the language of your Home Assistant profile. There is no option for it. It has the eight languages the integration has:

| Language | Code |
|---|---|
| German | `de` |
| English | `en` |
| Spanish | `es` |
| French | `fr` |
| Italian | `it` |
| Dutch | `nl` |
| Polish | `pl` |
| Portuguese | `pt` |

Any other language gets English. So does a single text that is missing in a language, instead of an empty space. The visual editor is translated too, with its help texts.

## How good the translations are

English is written together with each feature. The other seven languages are first drafts, made by machine translation and not yet read by a native speaker. They should be understandable, but some wording will be stiff or wrong. Corrections are welcome as an issue or a pull request. French has been checked against a user's own translation.

## Shared words

The card and the integration use the same words, so a text in the card matches the entity it comes from:

- A **mission** is one run of the robot: it is counted and listed ("Last mission").
- **Clean** is what the robot does and what a button asks for ("Start full clean").
- **Care** is the tab; **maintenance** is a task on it.
- In German the dock is the **Station**.

Plurals follow each language's rules (Polish has forms for "few" and "many"), and numbers, dates and times are written the way your language writes them.

## What comes from elsewhere

- **The robot's error texts** (title, what happened, what to do) come from the integration, in its languages.
- **Room names, favorite names and zone names** are yours, as they are in the iRobot app or the integration.
- **The states of select entities** (cleaning mode, carpet boost) come from the integration's translations. The passes (*Auto*, *One pass*, *Two passes*) the card names itself, with every Roomba+ version.
