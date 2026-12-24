<script setup lang="ts" generic="T extends string | number">
import { computed, nextTick, ref, useId, watch } from "vue";
import { Check, ChevronDown } from "@lucide/vue";

const props = defineProps<{
  label: string;
  modelValue: T;
  options: { value: T; label: string }[];
  disabled?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [value: T] }>();
const id = useId();
const trigger = ref<HTMLButtonElement>();
const list = ref<HTMLElement>();
const selected = computed(() =>
  props.options.findIndex((o) => o.value === props.modelValue),
);
const active = ref(-1);
const open = computed(() => active.value >= 0);

function close() {
  active.value = -1;
}
function outside(event: Event) {
  if (!trigger.value?.parentElement?.contains(event.target as Node)) close();
}
watch(open, (shown, _, onCleanup) => {
  if (!shown) return;
  document.addEventListener("click", outside);
  onCleanup(() => {
    document.removeEventListener("click", outside);
  });
});
async function highlight(index: number) {
  active.value = Math.max(0, Math.min(index, props.options.length - 1));
  await nextTick();
  list.value?.children[active.value]?.scrollIntoView({ block: "nearest" });
  list.value?.scrollIntoView({ block: "nearest" });
}
function choose(index: number) {
  emit("update:modelValue", props.options[index].value);
  close();
  trigger.value?.focus({ preventScroll: true });
}
function keydown(event: KeyboardEvent) {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    highlight(
      open.value
        ? active.value + (event.key === "ArrowDown" ? 1 : -1)
        : selected.value,
    );
  } else if (!open.value) return;
  else if (event.key === "Tab") return close();
  else if (event.key === "Home") highlight(0);
  else if (event.key === "End") highlight(props.options.length - 1);
  else if (event.key === "Escape") close();
  else if (event.key === "Enter" || event.key === " ") choose(active.value);
  else return;
  event.preventDefault();
}
</script>

<template>
  <div class="filter-select">
    <span :id="id + '-label'">{{ label }}</span>
    <button
      ref="trigger"
      type="button"
      role="combobox"
      :aria-labelledby="id + '-label'"
      :aria-expanded="open"
      :aria-controls="id"
      :aria-activedescendant="open ? id + '-' + active : undefined"
      :disabled="disabled"
      @keydown="keydown"
      @click="open ? close() : highlight(selected)"
    >
      {{ options[selected]?.label }} <ChevronDown aria-hidden="true" />
    </button>
    <div
      v-show="open"
      ref="list"
      :id="id"
      role="listbox"
      :aria-labelledby="id + '-label'"
    >
      <div
        v-for="(option, index) in options"
        :key="option.value"
        :id="id + '-' + index"
        role="option"
        :aria-selected="selected === index"
        :class="{ highlighted: active === index }"
        @click="choose(index)"
      >
        {{ option.label }}
        <Check v-if="selected === index" aria-hidden="true" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.filter-select {
  margin-top: 18px;
}
button,
[role="option"] {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 46px;
  padding: 10px 14px;
  color: var(--ink);
  cursor: pointer;
}
button,
[role="listbox"] {
  margin-top: 6px;
  background: var(--tint);
  border-radius: 12px;
}
button svg {
  color: var(--muted);
  width: 18px;
}
button[aria-expanded="true"] svg {
  transform: rotate(180deg);
}
[role="listbox"] {
  overflow-y: auto;
  max-height: min(276px, 32dvh);
  scrollbar-width: thin;
}
[role="option"] + [role="option"] {
  border-top: 1px solid var(--line);
}
[aria-selected="true"] {
  color: var(--green);
  font-weight: 600;
}
[role="option"]:hover,
button:focus-visible + div .highlighted {
  background: var(--wash);
}
button,
[role="listbox"] {
  scroll-margin-block: 90px calc(88px + env(safe-area-inset-bottom));
}
</style>
