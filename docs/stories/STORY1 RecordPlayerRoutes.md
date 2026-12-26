# As a Player record capture pokemons

## User story
As a Player I want to pick Pokemons that I have captured and remove them from future routes

## Background
In a Nuzlock you can only have one of each Pokemon, therefore when one is caught, it should be eliminated from future routes so that it cannot be caught again.

Only one pokemon may be caught per indexed location

Since only one catch is allowed, all other Pokémon should  remain visible but be marked unavailable, with “No available encounters” instead of adjusted rates

A caught Pokemon should exclude its entire evolution family—including earlier forms and branches from later routes. On earlier routes, family members remain visible but cannot be caught, they should be excluded from rate calculations

When a Pokemon is caught the encounter-rate calculation for other uncaught Pokemon should be adjusted, treat excluded encounters as rerolls and normalize the remaining rates.

Normalize eligible encounter rates separately for each game, area, method, and applicable set of conditions. In “both games” view, show separate rates where they differ. If no eligible encounters remain, show “No available encounters.”

If the available upstream rates don’t sum to 100%,  the app should normalize the recorded rates anyway and label them as estimates.

Caught pokemon should remain visible in the route it has been caught in, but should be removed from any future routes by game order. Its evolution-family members should also be visible at the capture location.

At earlier routes a player cannot record another catch from the same family, however the family should be visible. 

Each player should be identified by their name, names must be unique and case-insensitive. Each player should be able to play multiple runs, each run starts with all Pokemon being available, as the run progresses, Pokemon will be caught, and become unavailable for other routes.


when creating a run, leave the game flexible: A run can use the existing game filter, but its recorded catches apply regardless of which game is selected.

“game order” should use the approximate order in locations.js excluding its alphabetical fallback for unranked locations

If either the capture location or the location being viewed is unranked:
- Keep the caught family visible, marked already caught, and prevent another capture.
- Show that its position in game order is unknown; don’t present an adjusted rate that assumes whether it is earlier or later.
- Add the location to the curated order later, when its position is known.

Mistakes should be corrected and the family should be available again.

Branches and evolutions introduced after Black 2/White 2, and alternate forms should map to the same family

If a player records the wrong Pokémon or location, delete and re-record: Remove the mistaken catch, then record the correct one. Removing it makes its evolution family available again.

A correction that conflicts with another recorded catch should present an error message to say that "Two Pokemon from the same family cannot be caught.

## Acceptance criteria
- When I catch a Pokemon on a route, it should be removed from later routes (or at least be invisible)
- Evolutions of a caught Pokemon  should be removed from later locations
- Catch Pokemon, and verify that the encounter rate calculation for uncaught Pokemon has been correctly adjusted

## Technical context
- It is anticipated that a DB will be required, this should be documented in a schema document
- The DB will be implemented on Railway
- It is not necessary to support offline captures
- The game state should be persisted and avalailable when the player accesses the app from a different device
- There should be no security concerns about users, they do not need password. It is acceptable that an unkown user would be able to view or change a players runs.
- If two devices record the same evolution family at nearly the same time, accept  the first and show the second a conflict. 
-  If two devices record different Pokémon at one location, acccept the first and return a location-conflict error to the second.
