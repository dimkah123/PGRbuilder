<script>
    import { appState } from "$lib/state.svelte.js";
    import { t } from "$lib/i18n.js";
    import { fade, fly } from "svelte/transition";
    import { saveToCloud, getSaveButtonState } from "$lib/utils/cloud-save.js";

    let isOpen = $state(false);
    let buildName = $state("");
    let isSaving = $state(false);
    let isExporting = $state(false);
    let saveStatus = $state(null); // { success: boolean, message: string }
    let nameInput = $state();

    let { onSaveSuccess, saveState, onExport } = $props();

    export function open() {
        isOpen = true;
        // Default to current global title or generic
        buildName =
            appState.title ||
            (appState.builds[0]?.title && appState.builds[0].title !== "Build 1"
                ? appState.builds[0].title
                : (appState.frame || appState.char || "New") +
                  t("build_suffix"));
        saveStatus = null;
    }

    export function close() {
        console.log("Closing Save Modal");
        isOpen = false;
    }

    async function handleSave() {
        if (!buildName.trim()) return;

        isSaving = true;
        saveStatus = null;

        // Update global title in state
        appState.title = buildName.trim();

        const result = await saveToCloud();

        isSaving = false;

        // saveToCloud handles alerts for now, but we can eventually move it here.
        // For now, if successful, close after a short delay
        if (result.success) {
            // Optional: Update UI button state globally if needed, done in +page.svelte usually
            // But we can construct the success message here if we refactor cloud-save.
            // For now, rely on cloud-save's internal alerts/clipboard logic.
            close();
        }
    }

    async function handlePngExport() {
        if (!onExport || isExporting) return;
        isExporting = true;
        try {
            await onExport();
            close();
        } finally {
            isExporting = false;
        }
    }
</script>

{#if isOpen}
    <div
        class="modal-backdrop"
        role="button"
        tabindex="0"
        onclick={close}
        onkeydown={(e) => e.key === "Escape" && close()}
        transition:fade={{ duration: 300 }}
    >
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <div
            class="modal-content"
            role="document"
            onclick={(e) => e.stopPropagation()}
            onkeydown={(e) => e.stopPropagation()}
            in:fly={{ y: 20, duration: 300 }}
            out:fly={{ y: 20, duration: 200 }}
        >
            <div class="modal-header">
                <h2>{t("save_build") || "Save Build"}</h2>
                <button class="close-btn" onclick={close}>&times;</button>
            </div>

            <div class="modal-body compact-body">
                <!-- Left Side: Character Logic -->
                <div class="char-section">
                    {#if appState.charImg}
                        <img
                            src={appState.charImg}
                            alt="Character"
                            class="char-large-img"
                        />
                    {/if}
                    <div class="char-details">
                        <span class="char-name"
                            >{appState.char || "Unknown Unit"}</span
                        >
                        <span class="char-frame">{appState.frame || ""}</span>
                    </div>
                </div>

                <!-- Right Side: Inputs & Actions -->
                <div class="form-section">
                    <div class="input-group">
                        <label for="build-name"
                            >{t("build_name") || "Build Name"}</label
                        >
                        <input
                            id="build-name"
                            type="text"
                            bind:this={nameInput}
                            bind:value={buildName}
                            placeholder="Enter build name..."
                            onkeydown={(e) => e.key === "Enter" && handleSave()}
                        />
                    </div>

                    {#if saveStatus}
                        <div
                            class="status-msg"
                            class:error={!saveStatus.success}
                        >
                            {saveStatus.message}
                        </div>
                    {/if}

                    <div class="actions">
                        <button
                            class="btn btn-png"
                            onclick={handlePngExport}
                            disabled={isExporting || isSaving}
                            title={t("save_png")}
                        >
                            {isExporting ? "PNG..." : "PNG"}
                        </button>
                        <button
                            class="btn btn-save"
                            onclick={handleSave}
                            disabled={isSaving}
                        >
                            {#if isSaving}
                                {t("saving") || "Saving..."}
                            {:else}
                                {saveState?.style === "update"
                                    ? t("update_build") || "Update"
                                    : t("save_build") || "Save"}
                            {/if}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </div>
{/if}

<style>
    .modal-backdrop {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.85); /* Slightly darker to compensate */
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 2000;
        /* backdrop-filter: blur(5px); Removed for performance */
    }

    .modal-content {
        background: rgba(20, 20, 20, 0.95);
        border: 1px solid #444;
        width: 90%;
        max-width: 550px; /* Increased for split layout */
        display: flex;
        flex-direction: column;
        color: #fff;
        box-shadow: 0 0 20px rgba(0, 0, 0, 0.5);
        height: auto; /* Fit to content */
        max-height: 90vh; /* prevent overflow */
    }

    .modal-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 15px 20px;
        border-bottom: 1px solid #333;
        background: rgba(30, 30, 30, 0.5);
    }

    .modal-header h2 {
        margin: 0;
        font-size: 1.2rem;
        text-transform: uppercase;
        letter-spacing: 1px;
    }

    .close-btn {
        background: transparent;
        border: 1px solid transparent;
        color: #888;
        font-size: 1.5rem;
        cursor: pointer;
        padding: 0;
        line-height: 1;
        width: 32px;
        height: 32px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 4px;
        transition: all 0.2s;
        z-index: 10;
    }

    .close-btn:hover {
        color: #fff;
        background: rgba(255, 255, 255, 0.1);
        border-color: rgba(255, 255, 255, 0.2);
    }

    /* Redesigned Body */
    .modal-body.compact-body {
        display: flex;
        flex-direction: row; /* Horizontal layout */
        gap: 20px;
        padding: 20px;
    }

    /* Left Side */
    .char-section {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 10px;
        width: 140px; /* Fixed width for image column */
        text-align: center;
        flex-shrink: 0;
    }

    .char-large-img {
        width: 100%;
        height: auto;
        border-radius: 4px;
        border: 1px solid #444;
        background: rgba(0, 0, 0, 0.3);
    }

    .char-details {
        display: flex;
        flex-direction: column;
    }

    .char-name {
        font-weight: bold;
        color: var(--accent-red);
        font-size: 0.95rem;
        line-height: 1.2;
    }

    .char-frame {
        font-size: 0.8rem;
        color: #aaa;
    }

    /* Right Side */
    .form-section {
        flex: 1;
        display: flex;
        flex-direction: column;
        justify-content: space-between; /* Push actions to bottom */
        gap: 15px;
    }

    .input-group {
        display: flex;
        flex-direction: column;
        gap: 5px;
    }

    .input-group label {
        font-size: 0.9rem;
        color: #ccc;
    }

    .input-group input {
        padding: 10px;
        background: #111;
        border: 1px solid #444;
        color: #fff;
        font-size: 1rem;
        border-radius: 4px;
        outline: none;
    }

    .input-group input:focus {
        border-color: var(--accent-red, #f00);
    }

    .actions {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
        margin-top: auto; /* Push to bottom of form-section */
    }

    .btn {
        padding: 8px 20px;
        cursor: pointer;
        font-size: 0.9rem;
        border: 1px solid transparent;
        transition: all 0.2s;
        text-transform: uppercase;
        font-family: var(--font-header, sans-serif);
    }

    .btn-png {
        background: transparent;
        border: 1px solid #444;
        color: #ccc;
    }
    .btn-png:hover {
        border-color: #fff;
        color: #fff;
    }

    .btn-save {
        background: var(--accent-red, #d32f2f);
        color: #fff;
    }

    .btn-save:hover {
        background: #b71c1c;
        transform: translateY(-1px);
        box-shadow: 0 2px 5px rgba(0, 0, 0, 0.3);
    }

    .btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
    }

    /* Responsive Mobile */
    @media (max-width: 500px) {
        .modal-body.compact-body {
            flex-direction: column;
            align-items: center;
        }
        .char-section {
            width: 100px;
        }
        .form-section {
            width: 100%;
        }
    }
</style>
