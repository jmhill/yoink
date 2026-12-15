import { usingDrivers, describe, it, beforeEach } from '@yoink/acceptance-testing';
import type { BrowserActor } from '@yoink/acceptance-testing';

/**
 * verify-yoink starter proof: Capture via the real desktop UI path
 * (⌘K / Ctrl+K quick capture), then accessibility snapshot + screenshot.
 *
 * See .cursor/skills/verify-yoink/features/capture.md
 * Evidence: docs/pr-artifacts/verify-capture/
 */

const STORY = 'verify-capture';
const NOTE = 'Verify capture proof note';

usingDrivers(['playwright'] as const, (ctx) => {
  describe(`verify-yoink capture proof [${ctx.driverName}]`, () => {
    let alice: BrowserActor;

    beforeEach(async () => {
      alice = await ctx.createActor('alice-verify-capture-proof@example.com');
    });

    it('creates a capture through desktop quick-capture UI and records a11y + screenshot evidence', async () => {
      await alice.useDesktopViewport();
      await alice.openRailCapture();
      await alice.shouldSeeQuickAddCapture();
      await alice.pressQuickCaptureShortcut();
      await alice.shouldHaveQuickCaptureFocused();
      await alice.submitFocusedQuickCapture(NOTE);
      await alice.shouldSeeCaptureOnCurrentPane(NOTE);

      await alice.saveWalkthroughScreenshot({
        story: STORY,
        step: 'inbox_with_note',
      });
      await alice.saveAccessibilitySnapshot({
        story: STORY,
        step: 'inbox_with_note',
      });
    });
  });
});
