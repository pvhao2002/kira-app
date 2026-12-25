# kira-2sspeed — a man and a woman out of an action game

Date: 2026-12-25 · Status: approved by the owner in chat ("Dựng nhân vật mới"). Builds on
`2026-12-24-kira-2sspeed-streets-design.md` and replaces how its two people look.

## Intent

"Nhân vật nam và nhân vật nữ tạo hình xấu quá, làm nhân vật đẹp hơn đi." The owner then sent a picture of two people in
tactical gear, back to back, lit orange from one side and blue from the other, and asked for that kind of look. Later the
same day a third picture came, a racing driver in a black, crimson and white suit beside her car, with the beginning of
its prompt ("... a tailored, form-fitting racing jumpsuit in deep matte black, vibrant crimson red, and white trim, with
motorsport sponsor patches and racing stripes"). She is built after that one; he keeps the gear of the first.

What was wrong, seen in the game: his jacket is a balloon with a small head on it, the fringe is jagged, the mouth
half open; her face is long with a tiny painted mouth; both stand stiffly in flat light from the front.

## Goals and limits

- At the size of the room page both read as heroes of an action game: outline, hair, gear, coloured edges of light.
- Close by, in the shop, both faces are good to look at from every side the player can turn them to.
- Not as fine as the picture: that is an illustration, this is drawn eight times at once, on phones too. The budgets stay:
  less than 13,000 triangles and 330 KB each, 15 draw calls for a room of eight.
- Faces of our own. The two in the picture look much like Chris and Jill of Resident Evil and this site is public: the
  kind of haircut, clothes and light is taken over, not the faces and not the emblem on his shoulder.
- No guns and no holsters: hands steer, wave and dance here.
- Not in this change: new things to buy, new dance steps, the background of the pages, the bystanders on the streets.

## Approaches

- **A. The module's own scripts, all of it new: faces, hair, clothes, stance, light** — chosen. Everything stays ours,
  small, and can be rebuilt.
- **B. The same for faces and hair only.** Quicker, but half of what makes the picture is the gear.
- **C. Downloaded or generated models.** Ruled out by the rule that nothing downloaded goes into the game.

## Design

| | Nam (Alex) | Nữ (Elena) |
|---|---|---|
| Build | broad shoulders, narrow waist, strong forearms | athletic, long legs |
| Face | thick low brows, deep-set eyes, straight nose, square jaw, stubble, closed mouth | young: large dark eyes with strong lashes, arched brows, small nose, slim chin, a slight smile |
| Hair | short at the sides, full on top, swept to one side, forehead free | high, full, wavy ponytail; long locks that came loose on both sides of the face |
| Top | stand collar, sleeves rolled to the elbow | racing suit: black with crimson panels and white cord, long sleeves, badges, stand collar open over a closed black top |
| Over it | black plate vest with pouches | nothing |
| Below | cargo trousers, belt, knee pads, boots | the lower half of the suit, a crimson stripe down the side, wide belt with a metal buckle, ankle-high racing boots |
| Hands | fingerless gloves | fingerless racing gloves |

- **Shop colours** dye the top (what the shop calls Áo). On him that is the shirt; vest, belt, pads, gloves and boots stay as
  they are. On her it is the panels, everything else of the suit stays black and white: the alpha channel of her picture says
  how much of a spot takes the dye. The first item, free for everybody, is no longer one grey for both but "Màu của tay đua":
  slate for him, crimson for her, helmets white and black. The black leather item makes the top shine as before.
- **Badges** on her suit carry names out of the game only (KIRA, 2S SPEED, SEN, LỐC, BÃO, CỬU LONG). No real sponsor.
- **Nothing revealing**: the suit is open at the collar, over a top that is closed.
- **Names** go on deciding skin, hair, height and, on him, trousers and undershirt (`view/taste.ts`), so a room has no twins.
- **Stance**: weight on one leg, shoulders open, a hand at the belt.
- **Light**: less of it from the front, and two coloured edges from behind that stay on the same side of the screen for
  everyone: orange and magenta on him, blue and violet on her. Worked out in the shader, no extra draw call.
- **On the road** both wear exactly this under their helmets. So far he rode in clothes of his own.

## Left to the builder

Numbers of every shape, how triangles and picture space are shared out, the order of pieces. Pictures of faces and hair go
to the owner first, then the clothes, so that corrections come early; nobody waits for an answer.
