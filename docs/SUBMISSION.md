# Submission texts

Ready to paste. Check every number against the live page on the day, and update any that differ.

## Description

What it does. Standing Timber finds the old timber inside New York buildings that are about to be demolished. It reads the city's demolition filings as they are published, estimates how much wood each building holds, and shows the building turning back into the trees it was made from. It then drafts a message to the people who can save the wood, usually months before the permit is issued.

How we built it. It is a static web page with no server. It joins two live NYC Open Data sets in the browser: demolition filings and property records. It asks only for the columns it needs, so no names reach the page. The wood factors come from Wood X Buildings, a 2026 report for New York City. We checked them against published records from St. Louis, Ithaca and Portland, where crews took buildings apart by hand. The 3D view uses three.js. We wrote the code with Claude Code.

What's next. First, a trial with Save the timbers NYC, to learn whether early addresses lead to saved wood. Then Chicago, which publishes its wrecking permits the same way. After that, brick and steel from the same filings.

## Theme paragraph

Standing Timber targets one waste problem: old structural timber thrown away when New York buildings are demolished. About 1,000 old buildings are demolished or gutted there each year, and most of the remains go to landfill. We cover the full demolitions: 309 likely old-wood buildings were filed between 18 December 2025 and 17 December 2026. The people who rescue this wood find it hard to get much warning. The city publishes each filing a median of 202 days before the demolition permit, so we turn that filing into an early address with the timber already estimated. We will measure two things: the share of flagged buildings where a rescuer makes contact before the permit, and the board feet saved as a share of the board feet flagged. Both start at zero. The first trial succeeds if, by 30 June 2027, ten flagged buildings lead to ten contacts and at least two salvages.

## Video script

2 minutes 45 seconds. Screen recording with one voice.

| Time | On screen | Say |
|---|---|---|
| 0:00 to 0:15 | 1361 First Avenue as a plain brick block, with its filing date | "This building on First Avenue was filed for demolition on 16 December. From the street it is just brick. Watch what its public records tell us about the inside." |
| 0:15 to 0:45 | The walls fade. Beams appear, then rise and become 59 trees. | "This is a typical frame for a building this size. We can't see the real beams, but they have to cross from wall to wall at a steady spacing. So floor area, age and class tell us how much wood to expect: about 59 trees. Many trees used to build New York were 200 to 300 years old when they were cut. This is the forest inside one small building." |
| 0:45 to 1:25 | The city view | "Now the whole city. Each cluster is an old building filed for demolition in the last year that has no permit yet. There are about 200 of them, holding about 4,000 trees. Most of what comes out of New York's old buildings goes to landfill." |
| 1:25 to 1:55 | The page reloads. The newest filing opens. | "None of this is saved in advance. I'm reloading the city's filings now and opening the newest one. A different building, and the same answer in seconds." |
| 1:55 to 2:20 | The clock, then the drafted message | "Save the timbers NYC rescues this wood. Columbia's tree-ring scientists started it with a Brooklyn salvager, and they find it hard to get much warning. The filing comes a median of 202 days before the permit. Standing Timber gives them the address while there is still time." |
| 2:20 to 2:35 | The range beside each number, then the "How sure is this?" table | "We can't see through walls, so every number says likely. We checked the method on buildings that crews took apart by hand. On one from 1904, we were 15 percent above what they saved." |
| 2:35 to 2:45 | The live link and the repo link | "If the people who save this wood say early notice changes nothing, we will stop. Until then, see the forest inside a building before it falls." |
