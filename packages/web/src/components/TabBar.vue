<script setup lang="ts" generic="T extends string">
// Tabs: a row of buttons that picks which panel shows. Follows the ARIA tabs pattern: one tab
// in the tab order, arrows and Home/End move between tabs and select them. Panels take
// `role="tabpanel"` and `:aria-labelledby="tabId(value)"` from the parent.
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

const props = defineProps<{ tabs: readonly { value: T; label: string; count?: number | undefined }[]; idPrefix: string; label: string }>();
const model = defineModel<T>({ required: true });
const list = ref<HTMLElement | null>(null);

const tabId = (v: string) => `${props.idPrefix}-tab-${v}`;
const panelId = (v: string) => `${props.idPrefix}-panel-${v}`;
defineExpose({ tabId, panelId });

// When the tabs don't fit, the row scrolls; a fade on the side with more tabs says so.
const more = ref({ start: false, end: false });
function measure() {
  const el = list.value;
  if (!el) return;
  const rest = el.scrollWidth - el.clientWidth;
  more.value = { start: el.scrollLeft > 1, end: rest - el.scrollLeft > 1 };
}
let observer: ResizeObserver | undefined;
onMounted(() => {
  measure();
  if (list.value && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(measure);
    observer.observe(list.value);
  }
});
onBeforeUnmount(() => observer?.disconnect());
watch(() => props.tabs, () => void nextTick(measure));
// The picked tab scrolls into view, so a tab picked off-screen (from a link) shows.
watch(model, () =>
  void nextTick(() => {
    const el = list.value;
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && tab) {
      // Sideways only: the page itself never moves.
      const left = tab.offsetLeft - el.offsetLeft;
      if (left < el.scrollLeft) el.scrollLeft = left - 24;
      else if (left + tab.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = left + tab.offsetWidth - el.clientWidth + 24;
    }
    measure();
  }),
);

function onKey(e: KeyboardEvent) {
  const i = props.tabs.findIndex((t) => t.value === model.value);
  const n = props.tabs.length;
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  const next = props.tabs[(to + n) % n];
  if (!next) return;
  model.value = next.value;
  void nextTick(() => list.value?.querySelector<HTMLElement>(`#${CSS.escape(tabId(next.value))}`)?.focus());
}
</script>

<template>
  <div class="tabbar" :class="{ 'more-start': more.start, 'more-end': more.end }">
    <div ref="list" class="tabs" role="tablist" :aria-label="label" @keydown="onKey" @scroll.passive="measure">
      <button
        v-for="t in tabs"
        :id="tabId(t.value)"
        :key="t.value"
        type="button"
        role="tab"
        class="tab"
        :aria-selected="t.value === model"
        :aria-controls="panelId(t.value)"
        :tabindex="t.value === model ? 0 : -1"
        @click="model = t.value"
      >
        {{ t.label }}<span v-if="t.count !== undefined" class="count num">{{ t.count }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.tabbar {
  min-width: 0;
  border-bottom: var(--border-width) solid var(--line);
}
.tabs {
  display: flex;
  gap: var(--space-1);
  /* Over the bar's line, so the picked tab's mark sits on it. */
  margin-bottom: calc(-1 * var(--border-width));
  overflow-x: auto;
  scrollbar-width: none;
}
.more-start .tabs {
  mask-image: linear-gradient(to right, transparent, #000 32px);
}
.more-end .tabs {
  mask-image: linear-gradient(to left, transparent, #000 32px);
}
.more-start.more-end .tabs {
  mask-image: linear-gradient(to right, transparent, #000 32px, #000 calc(100% - 32px), transparent);
}
.tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: var(--space-2) var(--space-3);
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;
  white-space: nowrap;
}
.tab:hover {
  color: var(--text);
}
.tab[aria-selected="true"] {
  color: var(--text);
  font-weight: 600;
}
.tab[aria-selected="true"]::after {
  content: "";
  position: absolute;
  left: var(--space-2);
  right: var(--space-2);
  bottom: 0;
  height: 2px;
  border-radius: 2px;
  background: var(--accent);
}
.tab:focus-visible {
  outline-offset: -2px;
}
.count {
  padding: 0 6px;
  border-radius: var(--radius-chip);
  background: var(--raised);
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
}
</style>
