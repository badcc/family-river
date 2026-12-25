# family-river

Draws a family as a river, a map and a set of stories, straight from plain files. There is no database and nothing to build: change a file, load the page again.

A family is a folder of tables and text. [`example/`](example) is a small invented one, and [`example/FORMAT.md`](example/FORMAT.md) describes the files. The files matter and last. This app can be thrown away and written again.

## Look at a family

You need [Node](https://nodejs.org) 22 or newer.

```bash
npx github:badcc/family-river path/to/family
```

Give it several folders to see several families.

## Start your own

1. Copy `example/` to a new folder and replace the family with yours. Put it in a **private** repository on GitHub.
2. Work on it with any AI that can edit files, such as Claude Code or Codex. `AGENTS.md` tells it how.
3. If you want relatives to be able to ask for changes in issues, add an API key to the repository as the secret `ANTHROPIC_API_KEY` (Settings, Secrets and variables, Actions). Set a monthly limit on that key's workspace. To use another AI, replace one step in `.github/workflows/family.yml`.

## Check the files

```bash
npx github:badcc/family-river check path/to/family
```

It says what is wrong and on which line.

## Put it on a website

The website shows the families, takes new versions from GitHub every minute, and adds a box where people can ask for changes. It has no login of its own. **Something in front of it must decide who may open which address**, and pass on the person's name as `X-User`.

1. Copy `.env.example` to `.env` and fill it in.
2. `bin/deploy`

Every person also has an address of their own: `/trees/one/a-4/` is the family as seen from A-4. It has them, everyone above them and the way down to A-1, without the husbands and wives on the way. Let someone open only that address, and nothing about the others is sent to them:

- A text appears only if everyone it links to, as in A-5, is in the view. It can't tell when a text names someone without the number, so read a view before you send it.
- People on the way down have their names, dates and places, but no texts.
- If cousins married and a line goes on outside the view, there is no such view.

A new version that fails the checks isn't shown. The site keeps the one before it and tells `OWNER`.

## How a request travels

1. Someone writes in the box, on the whole family or on a view from one person. On the website, only `OWNER` and people with the same `X-User` can read it and the answers. It becomes an issue in the family's repository. Their files go to a branch of their own, `uploads/…`.
2. The workflow gives the issue to an AI on a machine that can read the repository but not change it. The AI reads the whole family, so an answer can mention people outside the view.
3. A second machine, without an AI, accepts only documents and evidence, checks them, saves them as a commit and answers.
4. The website picks up the commit within a minute. `/undo` as a comment takes it back, and so does the button on the website.

## If the history is rewritten

Anyone who can write to a private repository on a personal account can also rewrite its history. The website never follows that. It keeps its own full copy, stops updating, and tells `OWNER`. To put GitHub back as it was, copy the website's version to your computer and push it. With `one` as the family's name in `FAMILIES`:

```bash
ssh deploy@example.com 'cd /opt/family-river && docker compose exec -T site git -C /data/one bundle create - main' > one.bundle
```

```bash
git clone --branch main one.bundle one-restored
```

```bash
git -C one-restored push --force https://github.com/someone/one-family.git main
```

## Work on the app

`npm install`, then `npm test`. The page is in `src/`, and `src/read.js` turns the files into what it draws. The server and the checks both use it. `view.mjs` leaves out what can't be seen from one person. Never put a real family's data in this repository.

MIT license.
