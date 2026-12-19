# Standing Timber

**See the forest inside a building before it falls.**

![1361 First Avenue as about 59 trees, beside the page's estimate and drafted message](docs/screens/t-7.png)

- Live page: https://coconacodes.github.io/standing-timber/
- Video: **[add the link once it is recorded]**

Standing Timber reads New York City's live demolition filings and finds the buildings that likely hold old timber. It estimates how much wood is inside each one and shows the building turning back into the trees it was cut from. Then it drafts a message that a person can send to someone who saves old wood, while there is still time.

No salvage group has confirmed this idea yet.

| As it stands | The beams, in a typical layout | Beams in flight |
|---|---|---|
| ![A plain brick block](docs/screens/t-0.png) | ![Five floors of beams](docs/screens/t-2.8.png) | ![Beams lifting and turning into trees](docs/screens/t-5.5.png) |

## Run it

You need [Node](https://nodejs.org) 22 or newer. There are no keys and no server.

```
git clone https://github.com/coconacodes/standing-timber.git
cd standing-timber
npm install
npm run dev
npm test
```

`npm run dev` prints a local address to open. These are the other checks:

| Command | What it does |
|---|---|
| `npx tsc --noEmit` | Type check |
| `npm run test:browser` | Opens the built page in a real browser. Run `npx playwright install chromium` once first. |
| `npm run check-live` | Compares the live city totals with the run of 20 December 2026 |
| `npm run snapshot` | Refreshes the saved copy that shows when the city's site is down |

## How the estimate works

The wood factors come from *Wood X Buildings*, a 2026 report for New York City. They give cubic feet of wood per square foot of floor, by building class and age. For 1361 First Avenue, a walk-up apartment building from 1910:

| Step | Sum | Result |
|---|---|---|
| Wood | 8,152 square feet × 0.211 | 1,720 cubic feet |
| Board feet | × 12 | 20,640 board feet |
| Trees | ÷ 350 board feet a tree | about 59 trees |
| What a crew might save | × 0.7 to × 2.1 | 41 to 124 trees' worth |

A building is listed only if it passes five rules:

1. **Class:** a one-family or two-family house, walk-up apartments, a walk-up with shops, a warehouse or an office.
2. **Year:** built by 1938 for one-family houses, by 1901 for offices, and by 1916 for the rest.
3. **Height:** six floors or fewer.
4. **Size:** at least 600 square feet, and not a garage or shed.
5. **Filing:** a first filing for full demolition that was not withdrawn.

The beams in the drawing are a typical layout for a building that size. They are not a survey, and they are not used for the estimate.

## How it compares with real buildings

| Taken apart by hand | Floor area | Board feet saved by the crew | Our number | Difference |
|---|---|---|---|---|
| One building in St. Louis, 1904, mixed use | 13,000 sq ft | 28,500 | 32,916 | 15% above |
| One wooden building in Ithaca, New York, 1910, three apartments | 4,520 sq ft | 20,300 to 24,000 | 11,445 | 44% to 52% below |
| Average house in a Portland, Oregon programme | 1,260 sq ft | 3,400 | 3,009 to 4,717 | 12% below to 39% above |

None of these is in New York City. The Ithaca figures were turned from tonnes into board feet, so they depend on how heavy the wood was. The estimate is good enough to tell a big find from a small one, and not good enough to price the wood.

## What it cannot tell you

- Whether the building comes down, or whether the owner agrees to anything
- Whether the beams are still there, or whether anyone can reach them
- The species, grade and condition of the wood, or the exact year built
- Whether saving the wood pays
- Whether it is safe to handle. Old buildings can hold asbestos and lead paint.

## Data and privacy

| Source | Used for |
|---|---|
| [DOB NOW: Build, Job Application Filings](https://data.cityofnewyork.us/d/w9ak-ipjd) | Demolition filings, updated daily |
| [PLUTO](https://data.cityofnewyork.us/d/64uk-42ks) | Year, class, floors and floor area |
| NYC GeoSearch | The address box |

The page asks the filings for 13 columns only, and none holds a name, an email or a description. It calls no host but `data.cityofnewyork.us` and `geosearch.planninglabs.nyc`. It has no cookies and no tracking. It contacts nobody.

If the city's site does not answer, the page shows a saved copy under a banner with its date.

See [CREDITS.md](CREDITS.md) for the work this builds on. The code is under the [MIT licence](LICENSE).
