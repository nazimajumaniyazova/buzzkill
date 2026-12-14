# A pass with a screen reader

A checklist for playing Buzzkill with NVDA on Windows, screen by screen (#309): what to do, and
what the reader should say. The texts come from the English dictionary, `apps/web/src/i18n/en.ts`;
NVDA's own words around them ("button", "heading level 1", "dialog") vary with its version and
settings. Each mismatch becomes an issue of its own (see [Recording a finding](#recording-a-finding)).

## Before you start

- **NVDA.** The latest release from <https://www.nvaccess.org/download/>, with its default
  settings. Its modifier key, written NVDA below, is Insert; on the laptop layout it is Caps Lock.
- **Browser.** Chrome or Edge, the browsers most players use with NVDA. Firefox is worth a second
  pass later; note which one you use.
- **The game.** The deployed game at <https://buzzkill-nazimajumaniyazovas-projects.vercel.app>,
  which has the boards. Use a fresh profile or a private window, so the menu, the heroes and the
  achievements start as a new player sees them.
- **Language.** Play in English, the language of the texts below. Step 4 switches to Russian once,
  to check that the voice follows.
- **The speech viewer.** NVDA menu (NVDA+N) → Tools → Speech viewer shows every word NVDA says.
  Keep it open beside the browser: copy from it into the notes instead of writing from memory.
- **Eyes or not.** Play looking at the screen, but judge each step by ear: would a player who sees
  nothing know where they are and what to do next?

### NVDA keys used below

| Keys                    | What they do                                                         |
| ----------------------- | -------------------------------------------------------------------- |
| Tab, Shift+Tab          | Next and previous control                                            |
| H, Shift+H              | Next and previous heading (browse mode)                              |
| D                       | Next landmark: a navigation, a `main`, a named section (browse mode) |
| T, then Ctrl+Alt+arrows | Next table, then move between its cells (browse mode)                |
| Down arrow              | Read the next line (browse mode)                                     |
| NVDA+Tab                | Say the control that has focus again                                 |
| NVDA+Space              | Switch between browse mode and focus mode                            |
| Ctrl                    | Stop speaking                                                        |

In **browse mode** NVDA keeps the arrow keys and letters for itself, to read the page. In **focus
mode** they go to the page, which a game needs. NVDA switches to focus mode by itself on a text
field, a slider or a tab list; elsewhere, NVDA+Space does. A low beep means focus mode, a high one
browse mode.

## The pass

Tick a step when it says what is written; otherwise write what you heard under it.

### 1. Opening the page

- [ ] **Do:** open the game's address.
- [ ] **Hear:** the page title, "Buzzkill". If the game is still loading, a progress bar "Loading".
- [ ] **Do:** press H until a heading is read. **Hear:** "Buzzkill, heading level 1", and with
      Down arrow the tagline: "The year is 3023. Giant insects from outer space attack the city.
      Shoot them down."

### 2. The main menu

- [ ] **Do:** press D. **Hear:** "Main menu, navigation landmark".
- [ ] **Do:** Tab through the menu. **Hear**, in this order:
  - "Play, button"
  - "Daily challenge, button, Not played today yet"
  - "Boards, button"
  - "Settings, button"
  - "Achievements, button"
  - "Help, button"
- [ ] Nothing is read twice, and nothing is read without a name, such as a bare "button".

### 3. Help

- [ ] **Do:** Tab to Help and press Enter. **Hear:** "Help, heading level 1". Focus moves to
      the new screen's heading, so the reader says where you are without a key press.
- [ ] **Do:** read on with Down arrow. **Hear:** the rules: three hits end the run; the
      power-ups by their shapes (a crate, a heart, a hexagon, a lightning bolt); the Wasp Queen on
      the third and the sixth level, her bar that turns red and striped, and the two lines of her
      charge.
- [ ] **Do:** H through the sections. **Hear:** "Keyboard", "Gamepad", "Touch screen" and "In
      the menus", each a heading level 2, and the keys of each action under them.
- [ ] **Do:** Tab to "Back" and press Enter. **Hear:** "Buzzkill, heading level 1".

### 4. Settings

- [ ] **Do:** open Settings. **Hear:** "Settings, heading level 1".
- [ ] **Do:** Tab once. **Hear:** "Settings sections, tab control" and "Sound, tab, selected, 1
      of 5". NVDA should switch to focus mode by itself.
- [ ] **Do:** Right arrow through the tabs. **Hear:** "Display", "Gameplay", "Effects",
      "Controls", each with its position; the panel under it changes with the tab.
- [ ] **Sound tab.** Tab into the panel. **Hear:** "Sound, switch, on" (Space turns it off and
      says "off"); "Effects volume, slider" and "Music volume, slider" with their values, which the
      arrows change.
- [ ] **Display tab.** **Hear:** three radio groups, "Theme", "Motion" and "Language", each with
      its options and the checked one.
- [ ] **Language.** The Russian option is written in Russian, as each language names itself. Note
      whether NVDA says that name as Russian or spells it out with the English voice. Choose it.
      **Hear:** the screen's texts in Russian, in a Russian voice if NVDA has one (NVDA reads the
      page's language from the `lang` attribute). Switch back to English.
- [ ] **Gameplay tab.** **Hear:** "Difficulty" with Easy, Normal and Hard; "Game speed" with its
      options, and its hint: "A slower game leaves more time to react. Only games at 100% enter the
      leaderboard."
- [ ] **Effects tab.** **Hear:** each switch with its hint after its name and state, for example
      "Particles, switch, on, Sparks where shots hit, …".
- [ ] **Controls tab.** T to the table. **Hear:** a table "Keyboard" with the columns "Action",
      "Key 1", "Key 2". Each key is a button named like "Move up, key 1: Arrow up".
- [ ] **Do:** press Enter on "Move up, key 1". **Hear:** "Press a key for Move up, or Escape to
      cancel." Then press Escape. **Hear:** "No change."
- [ ] **Do:** press Enter on it again and press W. **Hear:** a message that W is now used, and
      if W belonged to another action, which key that action uses now.
- [ ] **Do:** "Reset keys". **Hear:** "The default keys are back."
- [ ] **Do:** Back. **Hear:** "Buzzkill, heading level 1".

To reach the queen in step 9 more easily, set Gameplay → Difficulty to Easy and the game speed
to 50% before the run; only the boards care about the speed.

### 5. Achievements

- [ ] **Do:** open Achievements. **Hear:** "Achievements, heading level 1" and "Kept on this
      device. Each run counts toward them."
- [ ] **Do:** H through the list. **Hear:** each achievement as a heading level 2 ("First swat",
      "Swatter", …), its description, and a progress bar such as "0 of 1"; an earned one says
      "Earned".

### 6. Choosing the hero

- [ ] **Do:** Play. **Hear:** "Choose your hero, heading level 1".
- [ ] **Do:** Tab. **Hear:** "Hero, grouping" and "Mike, radio button, checked, 1 of 4". Arrows
      move to Julie.
- [ ] Sam and Leo are read as unavailable, with what unlocks them, for example "Locked: earn the
      achievement “Regicide”. Defeat the queen." The arrows may skip them; Tab must not get stuck.
- [ ] **Do:** Tab to "Time of day". **Hear:** "Day" and "Night".
- [ ] **Do:** Tab to "Start". **Hear:** "Start, button", then "Back, button".

### 7. The run

- [ ] **Do:** press Enter on Start. **Hear:** "Game, main landmark" and "Buzzkill game screen,
      application" as focus moves into the game, the low beep of focus mode, and "Level 1. Go!"
      NVDA leaves browse mode by itself there (#369), so the game gets its keys.
- [ ] **Do:** press the arrows and Space without pressing anything else first. **See:** the hero
      moves and shoots. If NVDA reads the page instead, such as "no next landmark" on D, write it
      down with what NVDA said.
- [ ] **Hear, while you play**, each once, without having to look:
  - a hit on the hero: "Hit! 4 lives left." (Normal starts with 5 lives, Easy with 7, Hard with 3)
  - a heart: "Extra life! 5 lives now." (the lives as the game counts them)
  - a hexagon: "Shield on for 5 seconds." (the seconds as the game gives them)
  - a lightning bolt: "Rapid fire for 5 seconds."
  - a crate of rounds says nothing: the rounds are counted in the status.
- [ ] The messages do not cut each other off so often that one is lost; when they do, note it.
- [ ] Shots, explosions and the insects themselves say nothing, and the canvas is not read as a
      long or nameless graphic.

### 8. Pause

- [ ] **Do:** press Escape (or P). **Hear:** "Paused, dialog, The run waits for you." and
      "Resume, button".
- [ ] **Do:** Tab. **Hear:** "Quit to menu, button", "Close, button", then Resume again: focus
      stays inside the dialog.
- [ ] **Do:** with the dialog open, try to read the status: score, lives, ammo, level. Note
      whether you can: a modal dialog hides the page behind it, and a player who cannot see the
      screen has no other way to hear the score.
- [ ] **Do:** Resume. **Hear:** nothing unexpected; the run goes on, and the arrows move the hero.

### 9. The level's end and the queen

- [ ] **Do:** clear level 1. **Hear:** a dialog "Level 1 cleared, Score: …." with "Next level,
      button", said once. NVDA speaks the dialog that takes focus and drops the announcement made
      at the same moment, "Level 1 cleared. Score: …", which has the same words (#371).
- [ ] **Do:** Next level. **Hear:** "Level 2. Go!"
- [ ] **On level 3**, if you get there:
  - "The Wasp Queen is here! Dodge her stings."
  - In browse mode, her bar: "Wasp Queen, meter, 60 of 60" (100 of 100 on level 6).
  - "The queen is enraged! Watch out for her charge."
  - "The queen is defeated! Plus …"

### 10. The run's end

- [ ] **Do:** lose every life. **Hear:** "Game over, dialog, Score: …" and "Play again, button",
      said once. As in step 9, the assertive "Game over. Score: …" gives way to the dialog (#371).
- [ ] **Do:** Tab. **Hear:** "Watch the replay, button", "Back to menu, button", "Close, button".
- [ ] If an achievement was earned: "Achievement unlocked. First swat" (or its name), once.
- [ ] If the run could not be sent: "Run kept on this device. It goes to the boards once the
      game reaches the server."

### 11. The replay

- [ ] **Do:** Watch the replay. **Hear:** "Replay, main landmark".
- [ ] **Do:** Tab. **Hear:** "Replay controls" with "Pause, button" (it becomes "Play"), "Watch
      from the start, button" and a radio group "Speed" with "0.5×", "1×", "2×", "4×".
- [ ] **Do:** let it play to the end at 4×. Note whether "The replay is over." is said by itself,
      or only found by reading.
- [ ] **Do:** go back to the result and to the menu. **Hear:** at each screen, where you are.

### 12. The boards and the nickname

- [ ] **Do:** open Boards. **Hear:** "Boards, heading level 1" and the intro.
- [ ] **Do:** Tab. **Hear:** "Board, tab control" with a tab per difficulty and "Today".
- [ ] **Do:** T, then Ctrl+Alt+arrows. **Hear:** the caption, such as "Top 10, Normal", and each
      cell with its column: "Place", "Player", "Score", "Level", "Replay". Your own row ends in "(you)".
      A row's button says whose run it plays, such as "Watch the run of …".
- [ ] While the board loads: "Loading the board…", said once.
- [ ] **Do:** "Pick a nickname" (after a run was sent). **Hear:** "Your nickname, dialog, Other
      players see it next to your scores." and "Nickname, edit" with its rules.
- [ ] **Do:** type one letter and Save. **Hear:** the field read as invalid, with "A nickname has
      at least 2 characters." Then type a valid one and Save. **Hear:** the dialog closes, focus
      returns to the button, and the board shows the nickname.

### 13. The daily challenge

- [ ] **Do:** Daily challenge from the menu. **Hear:** "Daily challenge, heading level 1" and the
      date with "the same run for everyone today, by day at the normal difficulty."
- [ ] Only the hero is asked for; Start begins the run as in step 7.

### Everywhere

- [ ] Each new screen says its heading without a key press, and never "document" or nothing.
- [ ] No control is read without a name, and no image or decoration is read as "graphic".
- [ ] Escape closes every dialog, and focus returns to the button that opened it.

## Recording a finding

One issue per finding, with the template "Bug report", titled after what a player meets, such as
"The replay's end is not announced". In it:

- **Step:** the number and the line of this checklist.
- **Expected:** what the checklist says.
- **Heard:** the words from the speech viewer.
- **Setup:** NVDA version, browser and version, language of the game, Windows version.

Then link the issues in #309. Each is fixed, or kept with the reason it stays, and the result goes
into the table below and into `docs/architecture.md`.

## Passes

Each pass ran on Windows 11 (build 26300) with NVDA's default settings, by the owner.

| Date       | Reader        | Browser    | Language | Findings                                                                                                                                                         |
| ---------- | ------------- | ---------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-12 | NVDA 2026.3.2 | Chrome 158 | English  | Steps 1, 2, 4, 6, 7, 8 and 10 on v1.0.0. #369: the game took no keys in browse mode. #370: each settings tab read twice. #371: announcements lost under dialogs. |
| 2026-12-13 | NVDA 2026.3.2 | Chrome 158 | English  | Steps 4, 7, 9 and 13 on the preview of #372, which fixes #369. #370 still there.                                                                                 |
| 2026-12-14 | NVDA 2026.3.2 | Chrome 158 | English  | Every step on v1.0.1, which fixes #369 and #370, with #371 kept as documented. No new findings.                                                                  |
