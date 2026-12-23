<script setup lang="ts" generic="T extends string">
// A segmented control: a row of joined buttons, one picked, for switching between views of the
// same thing (a pack's dashboards). The ARIA radio group pattern: one button in the tab order,
// arrows and Home/End move the pick. Each option can carry an icon and a tip. On a narrow screen
// the row scrolls sideways instead of wrapping.
import { nextTick, ref, type Component } from "vue";
import { vTip } from "../tooltip";

export interface Segment<V extends string = string> {
  value: V;
  label: string;
  icon?: Component;
  /** Said in a tooltip and to screen readers after the label. */
  tip?: string;
}

const props = defineProps<{ options: readonly Segment<T>[]; label: string }>();
const model = defineModel<T>({ required: true });
const row = ref<HTMLElement | null>(null);

function onKey(e: KeyboardEvent) {
  const i = props.options.findIndex((o) => o.value === model.value);
  const n = props.options.length;
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: n - 1 }[e.key];
  if (to === undefined || n === 0) return;
  e.preventDefault();
  const next = props.options[(to + n) % n]!;
  model.value = next.value;
  void nextTick(() => row.value?.querySelector<HTMLElement>(`[data-value="${CSS.escape(next.value)}"]`)?.focus({ preventScroll: true }));
}
</script>

<template>
  <div ref="row" class="seg" role="radiogroup" :aria-label="label" @keydown="onKey">
    <button
      v-for="o in options"
      :key="o.value"
      v-tip="o.tip ?? ''"
      type="button"
      role="radio"
      class="seg-opt"
      :data-value="o.value"
      :aria-checked="o.value === model"
      :tabindex="o.value === model ? 0 : -1"
      @click="model = o.value"
    >
      <component :is="o.icon" v-if="o.icon" :size="14" aria-hidden="true" />
      <span class="seg-label">{{ o.label }}</span>
      <span v-if="o.tip" class="sr-only">, {{ o.tip }}</span>
    </button>
  </div>
</template>

<style scoped>
.seg {
  display: inline-flex;
  max-width: 100%;
  padding: 2px;
  gap: 2px;
  border: var(--border-width) solid var(--line);
  border-radius: var(--radius);
  background: var(--raised);
  overflow-x: auto;
  scrollbar-width: none;
}
.seg::-webkit-scrollbar {
  display: none;
}
.seg-opt {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 5px var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--muted);
  cursor: pointer;
  white-space: nowrap;
}
.seg-opt:hover {
  color: var(--text);
  background: var(--hover);
}
.seg-opt[aria-checked="true"] {
  background: var(--surface);
  color: var(--text);
  font-weight: 600;
  box-shadow: var(--shadow-sm, 0 1px 2px color-mix(in srgb, var(--text) 12%, transparent));
}
.seg-opt svg {
  flex: none;
  color: var(--muted);
}
.seg-opt[aria-checked="true"] svg {
  color: var(--accent);
}
</style>
