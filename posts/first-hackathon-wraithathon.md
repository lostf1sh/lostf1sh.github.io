---
title: my first hackathon
date: 2026-08-01
tags: [hackathon, personal, android, sefer]
excerpt: went to wraithathon with no idea what to expect, came back with second place and a lot of notes.
---

# my first hackathon

i went to my first hackathon last week. wraithathon, mobile track, roughly a day and a night. we came second.

i had been putting this off for years. every time one came up i found a reason: not ready, don't have a team, don't have an idea good enough. the actual reason was simpler than all of that. i had never done one and didn't want to be bad at it in a room full of people.

turns out nobody is watching you. everyone is staring at their own screen, panicking about their own thing.

## what we built

sefer. you write one sentence — `İstanbul'dan Kapadokya'ya 2 kişi, 3 günlük sakin ve bütçe dostu bir gezi planla` — and it gives you a day-by-day route with real transport prices, real hotels, a map, and links to actually book it.

android, kotlin, compose. i took the app, ertuğrul took the scraper: a small fastapi service pulling live prices off the sites that actually sell tickets. two repos, one demo.

the part i'm still happy about is where we let the model do things and where we didn't. gemini parses your sentence and shapes the days. it is not allowed to produce a single price. every number on screen comes from the data layer, and the line under the route title tells you which layer it came from — live scraper, bundled scrape, or an estimate.

that last bit is what actually saved the demo.

## the thing that saved the demo

the venue wifi was the venue wifi.

we had built a fallback chain mostly because it felt like the correct thing to do: try the live service, fall back to the last real scrape bundled into the apk, fall back to a distance-based estimate. never show an empty screen, and always say out loud which source you're on.

on stage the live service was not reachable. the app just quietly dropped a layer and kept going. nobody in the room could tell, and if they had asked, the answer was printed right there on the screen.

if there's one thing i took from this: **the demo is the product.** not the architecture, not the test suite. the three minutes in front of the jury is the whole thing you built, and every decision should be judged by whether it survives those three minutes with no network.

## the night

46 commits in about nineteen hours. i can watch the whole night in `git log`.

the early messages are full sentences. by 3am they read `f`, `easter`, `map arrows`, `earth kaldirildi tamamen`. somewhere in there the entire ui got rebuilt around the map because we realised navigating between screens was destroying and rebuilding the map twice on the way to a plan. that was not a planned refactor. that was 8pm, someone saying "this feels bad", and doing it anyway.

i also lost real time to turkish lowercase. `"İstanbul".lowercase()` doesn't do what you want with the default locale, and it silently stopped matching our own data. very funny at noon. not funny at 4am.

## what i'd do differently

- **sleep some.** i didn't. the code i wrote between 4 and 6am was mostly undone by 8. the hours were real, the progress wasn't.
- **write the demo script early.** we wrote ours near the end and then discovered which paths were fragile. doing it first would have told us what to build.
- **decide who owns what in the first hour.** we got this one right by accident. two people, two repos, one contract between them, almost no merge pain all night.
- **stop polishing.** i pushed a launcher icon fix at 5am. nobody looked at the launcher icon.

## going again

the honest summary: it was a day of building with no room to overthink, which is the condition i'm best in and almost never actually put myself in. the deadline does something no self-imposed plan has ever done for me.

second place is nice. the thing i'll keep is that i now know what a day of this feels like, and the next one won't have that "i've never done one" tax on it.

going to the next one.

- [sefer](https://github.com/lostf1sh/sefer) — the app
- [sefer-scraper](https://github.com/ertugrulerden/sefer-scraper) — the price service

-- moli
