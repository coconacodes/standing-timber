# Standing Timber

**Find the old beams in any building, before it falls.**

![An example building in London as 20 to 36 trees, among its real neighbours](docs/screens/any-3-trees.jpg)

- Live page: https://coconacodes.github.io/standing-timber/anywhere/
- Video: **[add the link once it is recorded]**

Standing Timber has two pages.

**[Any building in the world](https://coconacodes.github.io/standing-timber/anywhere/)** turns one tape measure into a list of timber:

1. Search an address, share where you are, or pick a building from the latest demolition permits in Chicago, Seattle, Austin and Vancouver. A building that isn't on the map can be drawn from its length and width.
2. Tap the right outline on the map. The building stands among its real neighbours.
3. Point the camera at the ceiling. Our own small AI model outlines the joists live, on your device. Lay a caliper across one joist or a bank card, and it works out the gap. You check the marks, and nothing changes until you press a button. "AI view" shows what the model sees. If it finds nothing or gets it wrong, mark the joists yourself.
4. Measure one joist's width and depth with a tape. The range shrinks with each number, and the page lays joists over the building's real shape. Until someone has looked, it promises nothing and says "up to".
5. Get the likely lengths and how many of each, ask "how many pieces at least this long?", and download the list.
6. Find carpenters, joiners, sawmills and reuse shops nearby, then pass the survey on as a link, a message or a printed poster with a QR code. The link holds the whole survey, so the next person can carry on measuring. No server keeps it.

**[New York](https://coconacodes.github.io/standing-timber/anywhere/new-york.html)** reads New York City's live demolition filings and finds the buildings that likely hold old timber, from the city's own property records. It estimates how much wood is inside each one and shows the building turning back into the trees it was cut from. Then it drafts a message that a person can send to someone who saves old wood, while there is still time.

No salvage group has confirmed this idea yet.

| Joists outlined on your own device | What our model sees | What would come out | A poster with the survey in its code |
|---|---|---|---|
| ![Joists outlined in green, with a caliper across one](docs/screens/any-2-photo.jpg) | ![The same ceiling with only the joists lit up](docs/screens/any-7-ai-view.jpg) | ![The list of joist lengths beside the building](docs/screens/any-4-measured.jpg) | ![A poster that says don't bin the beams](docs/screens/any-6-poster.jpg) |

These pictures use the built-in example. Its joist sizes are made up to show how the page works, and nobody has measured that building.

The New York page:

| As it stands | The beams, in a typical layout | Beams in flight |
|---|---|---|
| ![A plain brick block](docs/screens/t-0.png) | ![Five floors of beams](docs/screens/t-2.8.png) | ![Beams lifting and turning into trees](docs/screens/t-5.5.png) |

## Run it

You need [Node](https://nodejs.org) 22 or newer. There are no keys and no server.

```
git clone -b anywhere https://github.com/coconacodes/standing-timber.git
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

## Where it has been entered

The New York page was built from 19 December 2026 and entered in Arbiter Hacks V1. The worldwide page, the photo reader and the joist model came after that. The newest version is on this `anywhere` branch, and `main` holds an earlier one.

## How the AI works

Everything runs inside the browser with [ONNX Runtime Web](https://onnxruntime.ai). **The picture never leaves the device.**

| Step | What does it |
|---|---|
| Which pixels are joists? | **Our own model** ([joists.onnx](src/world/joists.onnx), 4 MB, a million weights) marks the underside of every joist |
| Do they make a row? | Our own code ([row.ts](src/world/row.ts)) fits a line to each joist, joins the pieces behind pipes, and solves the perspective of the whole row, so the gap is right even when the camera is tilted |
| How big is that? | The person lays a caliper over one joist or a bank card |
| Is it wood? Only if someone asks | [CLIP ViT-B/16](https://huggingface.co/Xenova/clip-vit-base-patch16), a pretrained model of 87 MB, compares the photo with 14 descriptions, such as "exposed wooden joists" and "a concrete ceiling". It is pinned to one version and checked against its SHA-256 before it runs |

### How we trained it

We found no public set of ceiling photos with the joists marked, so we drew one. [draw.mjs](train/draw.mjs) builds ceilings in three.js and saves each picture with the exact place of every joist. It varies the wood, boards, light, tilt, main beams, columns, pipes, lamps, carving and painted patterns, and it draws rooms with no joists too.

The model starts from MobileNetV3-Small, which has already learned from everyday photos, with a small decoder on top. [train.py](train/train.py) taught it joists on about 16,000 drawn ceilings, on one laptop graphics card. No real photo was used for training.

To train it again:

```bash
node train/draw.mjs . pictures/a 2000 1            # draw 2,000 ceilings
SIZE=2 node train/draw.mjs . pictures/test 100 9   # draw a test set, larger and with known sizes
python train/train.py pictures/a 6000 joists       # teach the model, 6,000 steps
node train/test.mjs pictures/test joists.onnx      # test it
```

The top of each file says what it needs.

Our first version used a pretrained depth model and hand-written rules. We kept the new one only because it did better on the same tests:

| Test | First version | Our model |
|---|---|---|
| Real photos with a row of joists: row found | 9 of 15 | 9 of 15 |
| Real photos without one: marked by mistake | 5 of 67 | **0 of 67** |
| 144 drawn ceilings the model had not seen: row found | 78 | **125** |
| Those gaps, within 18% of the true one | 52 of 78 | **112 of 125** |
| Size of the model | 27 MB | **4 MB** |

What these numbers hide:

- One person judged the photos, and left out those that could be read either way.
- We looked at 68 of the 82 photos while improving the row finder, and set its cut-off on them. The other 14 were kept back and tested once. They had only two rows of joists. The model missed both, and marked none of the 12 others.
- The gaps were checked on drawn ceilings, because no real one with known sizes was at hand.

The wood check said wood for 17 of 22 photos that show wood, and for 1 of 6 that don't.

So the AI only suggests. A gap from a photo keeps an 18% margin on each side, and the message and the poster say that a model read it. A tape always replaces it. The AI cannot tell the species, strength or condition of wood.

## How the worldwide count works

The outline comes from OpenStreetMap. Joists run the short way across it, stop 30 cm inside each outer wall, and are cut to the longest clear length you give (5 m until you change it).

| Before anyone measures | Low | High |
|---|---|---|
| Joist width | 45 mm | 75 mm |
| Joist depth | 150 mm | 250 mm |
| Gap, middle to middle | 600 mm | 400 mm |

These limits are our own assumption, not a survey. The low end also leaves out a fifth of the joists for stairs, chimneys and earlier work, which is an assumption too. If nobody has seen wood, the low end is zero. **No finished survey has been checked against a building taken apart by hand.**

## How the New York estimate works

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

- Whether a building outside New York has wooden floors at all, until someone looks
- Whether every floor is built like the one that was measured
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
| [OpenStreetMap](https://www.openstreetmap.org/copyright), through Overpass | Building outlines and nearby trades, worldwide page |
| [OpenFreeMap](https://openfreemap.org) | The same outlines, when Overpass is busy |
| [Photon](https://photon.komoot.io) | The worldwide address box |
| [Chicago](https://data.cityofchicago.org/d/ydr8-5enu), [Seattle](https://data.seattle.gov/d/76t5-zqzr), [Austin](https://data.austintexas.gov/d/3syk-w9eu), [Vancouver](https://opendata.vancouver.ca/explore/dataset/issued-building-permits) | The latest demolition permits |

The New York page asks the filings for 13 columns only, and none holds a name, an email or a description. It calls no host but `data.cityofnewyork.us` and `geosearch.planninglabs.nyc`. Neither page has cookies or tracking, and neither contacts anyone.

The worldwide page sends what you search for, or your position if you share it, to Photon, Overpass and OpenFreeMap. These are free community services with no promise to be up, so there is a second source for the outlines. The joist model comes with the page. The optional wood check comes from Hugging Face, which sees that a browser asked for it but never sees a photo. It asks the four cities only for a permit number, date, address and position. A shared link holds the address and the measurements, so anyone with the link can read them. A phone number or email typed for a poster stays on the poster.

If the city's site does not answer, the page shows a saved copy under a banner with its date.

See [CREDITS.md](CREDITS.md) for the work this builds on. The code is under the [MIT licence](LICENSE).
