import type { Meta, StoryObj } from '@storybook/react-vite';
import type { JSX } from 'react';
import { expect, userEvent, within } from 'storybook/test';

import {
  Button,
  Inline,
  KeyHint,
  Menu,
  MenuItem,
  RadioGroup,
  Slider,
  Stack,
  Switch,
  Tabs,
  TextField,
} from '.';

/**
 * Every state of every control on one page (#312), for a look under forced colors, where the
 * system replaces the page's colors: open it with Chrome's DevTools emulating `forced-colors:
 * active`, or under a Windows contrast theme. The play function checks that each state still
 * shows. `pnpm test:storybook` runs it, like every story, once in Chromium as it is and once with
 * forced colors emulated.
 */
const meta = {
  title: 'States',
  parameters: {
    docs: { subtitle: 'Every state of every control, for a look under forced colors' },
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

/** Whether a computed color paints anything. */
const paints = (color: string): boolean =>
  color !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(color);

/** The color behind an element: the first background of an ancestor that paints. */
function backdrop(element: Element): string {
  for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
    const color = getComputedStyle(parent).backgroundColor;
    if (paints(color)) {
      return color;
    }
  }
  return getComputedStyle(document.documentElement).backgroundColor;
}

/** Whether an element shows against what is behind it, by its fill, border or outline. */
function stands(element: Element): boolean {
  const style = getComputedStyle(element);
  const behind = backdrop(element);
  const edges = [
    [style.borderTopStyle, style.borderTopWidth, style.borderTopColor],
    [style.outlineStyle, style.outlineWidth, style.outlineColor],
  ] as const;
  return [
    style.backgroundColor,
    ...edges.map(([kind, width, color]) =>
      kind !== 'none' && Number.parseFloat(width) > 0 ? color : 'transparent',
    ),
  ].some((color) => paints(color) && color !== behind);
}

/** What an element looks like, by every property its states change. */
function look(element: Element): string {
  const style = getComputedStyle(element);
  const sides = (['Top', 'Right', 'Bottom', 'Left'] as const).map((side) => {
    const width = style.getPropertyValue(`border-${side.toLowerCase()}-width`);
    return Number.parseFloat(width) > 0
      ? `${width} ${style.getPropertyValue(`border-${side.toLowerCase()}-color`)}`
      : 'none';
  });
  return [
    style.color,
    style.backgroundColor,
    ...sides,
    style.boxShadow,
    style.opacity,
    style.textDecorationLine,
  ].join(' | ');
}

/** Whether the focus ring of an element shows: a 2px outline in a color unlike what is behind. */
function ringShows(element: Element): boolean {
  const style = getComputedStyle(element);
  return (
    style.outlineStyle !== 'none' &&
    Number.parseFloat(style.outlineWidth) >= 2 &&
    paints(style.outlineColor) &&
    style.outlineColor !== backdrop(element)
  );
}

/** The drawn parts of a switch: the track, hidden from assistive technology, and its thumb. */
function partsOf(control: Element): { readonly track: Element; readonly thumb: Element } {
  const track = control.querySelector('[aria-hidden="true"]');
  const thumb = track?.firstElementChild;
  if (track === null || thumb === null || thumb === undefined) {
    throw new Error(`No track and thumb in ${control.outerHTML}`);
  }
  return { track, thumb };
}

function Overview(): JSX.Element {
  return (
    <Stack gap="lg" align="start">
      <Inline gap="md" align="center">
        <Button>Play</Button>
        <Button variant="secondary">Settings</Button>
        <Button variant="danger">Quit</Button>
        <Button disabled>Locked</Button>
        <Button loading>Saving</Button>
      </Inline>
      <Inline gap="lg" align="center">
        <Switch label="Music" />
        <Switch label="Sound effects" defaultChecked />
        <Switch label="Vibration" disabled />
        <Switch label="Subtitles" defaultChecked disabled />
      </Inline>
      <Tabs
        label="Settings"
        defaultValue="audio"
        items={[
          { value: 'controls', label: 'Controls', panel: <p>Arrow keys move.</p> },
          { value: 'audio', label: 'Audio', panel: <p>Sound effects at 30 %.</p> },
          { value: 'cheats', label: 'Cheats', panel: <p>There are none.</p>, disabled: true },
        ]}
      />
      <RadioGroup
        label="Difficulty"
        name="difficulty"
        defaultValue="normal"
        options={[
          { value: 'easy', label: 'Easy' },
          { value: 'normal', label: 'Normal' },
          { value: 'hard', label: 'Hard', disabled: true, description: 'Win on Normal first' },
        ]}
      />
      <Slider label="Music volume" defaultValue={30} />
      <Inline gap="lg" align="start">
        <TextField label="Nickname" defaultValue="Bee" />
        <TextField label="Team" defaultValue="!!" error="Letters and digits only" />
      </Inline>
      <Inline gap="sm" align="center">
        <KeyHint symbol="←">Left arrow</KeyHint>
        <KeyHint>Space</KeyHint>
        <KeyHint kind="gamepad">A</KeyHint>
      </Inline>
      <Menu label="Options" variant="secondary" defaultOpen>
        <MenuItem>Resume</MenuItem>
        <MenuItem disabled>Save replay</MenuItem>
        <MenuItem>Quit to menu</MenuItem>
      </Menu>
    </Stack>
  );
}

/** Every state shows, by fill, border, weight or position, whatever the colors around it. */
export const AllStates: Story = {
  render: () => <Overview />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step('a switch shows its track and thumb, and whether it is on', async () => {
      const off = canvas.getByRole('switch', { name: 'Music' });
      const on = canvas.getByRole('switch', { name: 'Sound effects' });
      for (const control of [off, on]) {
        const { track, thumb } = partsOf(control);
        await expect(stands(track)).toBe(true);
        await expect(stands(thumb)).toBe(true);
      }
      await expect(look(partsOf(on).track)).not.toBe(look(partsOf(off).track));
    });

    await step('a disabled control looks unlike an enabled one', async () => {
      const pairs = [
        [
          canvas.getByRole('button', { name: 'Locked' }),
          canvas.getByRole('button', { name: 'Play' }),
        ],
        [
          canvas.getByRole('switch', { name: 'Vibration' }),
          canvas.getByRole('switch', { name: 'Music' }),
        ],
        [
          canvas.getByRole('tab', { name: 'Cheats' }),
          canvas.getByRole('tab', { name: 'Controls' }),
        ],
        [
          canvas.getByText('Hard', { selector: 'label' }),
          canvas.getByText('Easy', { selector: 'label' }),
        ],
        [
          // Not the first item, which takes focus as the menu opens.
          canvas.getByRole('menuitem', { name: 'Save replay' }),
          canvas.getByRole('menuitem', { name: 'Quit to menu' }),
        ],
      ] as const;
      for (const [disabled, enabled] of pairs) {
        await expect(look(disabled)).not.toBe(look(enabled));
      }
    });

    await step('the selected tab looks unlike the others', async () => {
      await expect(look(canvas.getByRole('tab', { name: 'Audio' }))).not.toBe(
        look(canvas.getByRole('tab', { name: 'Controls' })),
      );
    });

    await step('an invalid field looks unlike a valid one', async () => {
      await expect(look(canvas.getByRole('textbox', { name: 'Team' }))).not.toBe(
        look(canvas.getByRole('textbox', { name: 'Nickname' })),
      );
    });

    await step('every control that takes focus shows a ring', async () => {
      const withoutRing: string[] = [];
      await userEvent.click(canvasElement);
      for (let press = 0; press < 20; press += 1) {
        await userEvent.tab();
        const focused = document.activeElement;
        if (focused === null || !canvasElement.contains(focused)) {
          break;
        }
        if (!ringShows(focused)) {
          withoutRing.push(focused.outerHTML.slice(0, 80));
        }
      }
      await expect(withoutRing).toEqual([]);
    });
  },
};
