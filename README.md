# Rowmend

Drop in messy spreadsheets and get one clean report. Everything runs in your browser, and your files are never uploaded.

![Rowmend with its made-up sample files loaded](docs/screenshot.png)

## Try it

Download [`docs/index.html`](docs/index.html) and open it in a browser. It works offline and opens with made-up sample files. The same files are in [`samples/`](samples) if you want to drop them in yourself.

## What it does

- Combines Excel (`.xlsx`) and CSV files, even when their columns have different names
- Finds the headings under titles and blank lines
- Writes dates, amounts and names one way
- Takes out copies, repeated headings and total lines, and lists them so you can put them back
- Marks doubtful rows, such as a missing amount, for a person to check
- Adds up totals by month and by customer, separately for each currency
- Downloads an Excel or CSV report
- Estimates the time saved, from numbers you can change

## What it can't do

- Read PDFs, scans, photos or old `.xls` files
- Convert currencies
- Recognise column names that aren't in English (you can match them by hand)
- Save your work after the page closes

Look over every report before relying on it for tax or payments.

## Find your way around the code

Start with `src/cleaning/clean.js`. Its first lines list the cleaning steps in order.

```
src/
  index.html          The page's layout and text
  styles.css          Colours, sizes and spacing
  read-files.js       Opens CSV and Excel files
  write-report.js     Makes the Excel and CSV reports
  sample-files.js     Made-up sample data
  cleaning/
    clean.js          The main cleaning steps
    fields.js         The columns and headings it knows
    columns.js        Works out what each column means
    dates.js          Reads dates
    numbers.js        Reads amounts
    text.js           Helpers for text and currencies
    copies.js         Finds repeated records
    totals.js         Adds up totals and estimates time saved
  page/
    main.js           Responds to clicks and dropped files
    overview.js       Draws the figures, bars and time saved
    results.js        Draws the tables and tabs
    format.js         Writes money, counts and times
    save-file.js      Downloads the finished file
test/                 Automatic checks
build.js              Joins everything into docs/index.html
```

**An easy first change:** open `src/cleaning/fields.js` and add a heading that your files use, such as `'buyer'` in the `name` list.

## Build it

You need [Node.js](https://nodejs.org) 20.11 or newer.

```sh
npm install
npm test
npm run build
```

`npm run build` writes `docs/index.html`. Run it after every change, because that file is the finished app. With Chrome installed, `npm run test:page` tries the finished page.

`npm audit` and GitHub may warn about `unzipper` and `uuid`, which ExcelJS installs. `unzipper` isn't in the finished page, and the `uuid` warning is about functions that ExcelJS doesn't use here. Don't run `npm audit fix --force`, because it swaps in a very old ExcelJS.

## Licence

Rowmend is under the [MIT licence](LICENSE). It includes [ExcelJS](https://github.com/exceljs/exceljs) and other open-source packages, listed with their licences in [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). Also, built with help from Claude, an AI assistant.
