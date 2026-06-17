// Application State
let state = {
    releases: [],
    filteredReleases: [],
    selectedReleaseId: null,
    currentFilter: 'all',
    searchQuery: ''
};

// DOM Elements
const sidebar = document.getElementById('sidebar');
const mobileToggle = document.getElementById('mobile-toggle');
const refreshBtn = document.getElementById('refresh-btn');
const refreshIcon = document.getElementById('refresh-icon');
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');
const categoryFilters = document.getElementById('category-filters');
const cardsList = document.getElementById('cards-list');
const loadingState = document.getElementById('loading-state');
const skeletonList = document.getElementById('skeleton-list');
const emptyState = document.getElementById('empty-state');
const statusBanner = document.getElementById('status-banner');
const syncTimeSpan = document.getElementById('sync-time');

// Composer DOM Elements
const composerColumn = document.getElementById('composer-column');
const composerPlaceholder = document.getElementById('composer-placeholder');
const mainComposer = document.getElementById('main-composer');
const closeComposerBtn = document.getElementById('close-composer');
const selectedBadge = document.getElementById('selected-badge');
const selectedDate = document.getElementById('selected-date');
const selectedContentPreview = document.getElementById('selected-content-preview');
const selectedLink = document.getElementById('selected-link');
const tweetTextarea = document.getElementById('tweet-textarea');
const charCountSpan = document.getElementById('char-count');
const charProgressCircle = document.getElementById('char-progress');
const tweetPreviewText = document.getElementById('tweet-preview-text');
const tweetPreviewTime = document.getElementById('tweet-preview-time');
const copyTweetBtn = document.getElementById('copy-tweet-btn');
const tweetBtn = document.getElementById('tweet-btn');

// Toast DOM Elements
const toast = document.getElementById('toast');
const toastIcon = document.getElementById('toast-icon');
const toastMessage = document.getElementById('toast-message');

// Circle Circumference for character limit indicator
const radius = charProgressCircle.r.baseVal.value;
const circumference = radius * 2 * Math.PI;
charProgressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
charProgressCircle.style.strokeDashoffset = circumference;

// Theme Colors mapping for categories (used for card accent borders)
const categoryColors = {
    'Feature': '#10b981',
    'Announcement': '#f59e0b',
    'Issue': '#ef4444',
    'Changed': '#06b6d4',
    'Deprecated': '#8b5cf6',
    'General': '#64748b'
};

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    fetchReleases();
});

// Event Listeners Setup
function setupEventListeners() {
    // Mobile Sidebar Toggle
    mobileToggle.addEventListener('click', () => {
        sidebar.classList.toggle('open');
        if (sidebar.classList.contains('open')) {
            // Close composer if sidebar opens on mobile
            composerColumn.classList.remove('open');
        }
    });

    // Close Composer Drawer
    closeComposerBtn.addEventListener('click', () => {
        composerColumn.classList.remove('open');
    });

    // Refresh Button Click
    refreshBtn.addEventListener('click', () => {
        fetchReleases(true);
    });

    // Search Input listener
    searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value.toLowerCase().trim();
        clearSearchBtn.style.display = state.searchQuery ? 'block' : 'none';
        filterAndRender();
    });

    // Clear Search Input
    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        state.searchQuery = '';
        clearSearchBtn.style.display = 'none';
        filterAndRender();
        searchInput.focus();
    });

    // Category Filter Selection
    categoryFilters.querySelectorAll('.filter-item').forEach(item => {
        item.addEventListener('click', () => {
            categoryFilters.querySelector('.filter-item.active').classList.remove('active');
            item.classList.add('active');
            state.currentFilter = item.dataset.category;
            filterAndRender();
            
            // Close sidebar on mobile after selection
            if (window.innerWidth <= 768) {
                sidebar.classList.remove('open');
            }
        });
    });

    // Live Tweet Editor
    tweetTextarea.addEventListener('input', () => {
        updateTweetEditorState();
    });

    // Copy Tweet Button
    copyTweetBtn.addEventListener('click', copyTweetToClipboard);

    // Tweet on X Button
    tweetBtn.addEventListener('click', postTweetToX);
}

// Fetch Release Notes from Flask API
async function fetchReleases(bypassCache = false) {
    // Start spin animation & show loader
    refreshIcon.classList.add('spinning');
    refreshBtn.disabled = true;
    
    loadingState.style.display = 'flex';
    skeletonList.style.display = 'block';
    cardsList.style.display = 'none';
    emptyState.style.display = 'none';
    statusBanner.style.display = 'none';

    try {
        const url = `/api/releases${bypassCache ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const result = await response.json();

        if (result.success) {
            state.releases = result.data;
            syncTimeSpan.textContent = result.last_updated;
            
            // Display warnings if fallback is active
            if (result.warning) {
                statusBanner.textContent = result.warning;
                statusBanner.style.display = 'flex';
            }

            // Populate category filter numbers
            updateCategoryCounts();
            
            // Filter and render list
            filterAndRender();
        } else {
            showToast(result.error || 'Failed to fetch release notes', 'error');
            showEmptyState();
        }
    } catch (err) {
        console.error('Error fetching releases:', err);
        showToast('Server connection failed. Is the app running?', 'error');
        showEmptyState();
    } finally {
        refreshIcon.classList.remove('spinning');
        refreshBtn.disabled = false;
        loadingState.style.display = 'none';
        skeletonList.style.display = 'none';
    }
}

// Calculate and render category counts
function updateCategoryCounts() {
    const counts = {
        all: state.releases.length,
        Feature: 0,
        Announcement: 0,
        Issue: 0,
        Changed: 0,
        Deprecated: 0,
        General: 0
    };

    state.releases.forEach(release => {
        const cat = release.category;
        if (counts.hasOwnProperty(cat)) {
            counts[cat]++;
        } else {
            counts['General']++;
        }
    });

    // Render counts to elements
    document.getElementById('count-all').textContent = counts.all;
    document.getElementById('count-feature').textContent = counts.Feature;
    document.getElementById('count-announcement').textContent = counts.Announcement;
    document.getElementById('count-issue').textContent = counts.Issue;
    document.getElementById('count-changed').textContent = counts.Changed;
    document.getElementById('count-deprecated').textContent = counts.Deprecated;
    document.getElementById('count-general').textContent = counts.General;
}

// Filter releases based on search query and active category
function filterAndRender() {
    state.filteredReleases = state.releases.filter(release => {
        // Category Filter match
        const matchesCategory = state.currentFilter === 'all' || release.category === state.currentFilter;
        
        // Search query match
        const matchesSearch = 
            release.date.toLowerCase().includes(state.searchQuery) ||
            release.category.toLowerCase().includes(state.searchQuery) ||
            release.body_text.toLowerCase().includes(state.searchQuery);
            
        return matchesCategory && matchesSearch;
    });

    renderCards();
}

// Render cards into UI
function renderCards() {
    cardsList.innerHTML = '';
    
    if (state.filteredReleases.length === 0) {
        showEmptyState();
        return;
    }

    emptyState.style.display = 'none';
    cardsList.style.display = 'flex';

    state.filteredReleases.forEach(release => {
        const card = document.createElement('article');
        card.className = `release-card ${state.selectedReleaseId === release.id ? 'selected' : ''}`;
        
        // Dynamic theme color variable for border accent
        const color = categoryColors[release.category] || categoryColors['General'];
        card.style.setProperty('--theme-color', color);
        
        card.innerHTML = `
            <div class="card-header">
                <div class="card-meta-left">
                    <span class="badge ${release.category.toLowerCase()}">${release.category}</span>
                    <span class="card-date">${release.date}</span>
                </div>
                <div class="select-indicator" aria-hidden="true">
                    <i class="fa-solid fa-check"></i>
                </div>
            </div>
            <h3 class="card-title">${release.category} Update</h3>
            <div class="card-body">
                ${release.body_text}
            </div>
        `;

        card.addEventListener('click', () => {
            selectRelease(release);
        });

        cardsList.appendChild(card);
    });
}

function showEmptyState() {
    cardsList.style.display = 'none';
    emptyState.style.display = 'flex';
}

// Select a release card and open the tweet composer
function selectRelease(release) {
    state.selectedReleaseId = release.id;
    
    // Highlight active card visually
    document.querySelectorAll('.release-card').forEach(card => {
        card.classList.remove('selected');
    });
    
    // Find card and select
    const cards = Array.from(cardsList.children);
    const index = state.filteredReleases.findIndex(r => r.id === release.id);
    if (index !== -1 && cards[index]) {
        cards[index].classList.add('selected');
    }

    // Prepare and open composer column
    composerPlaceholder.style.display = 'none';
    mainComposer.style.display = 'flex';
    
    // Toggle class for drawer animations on desktop / tablet
    composerColumn.classList.add('open');
    if (window.innerWidth <= 768) {
        // Close sidebar if open on mobile
        sidebar.classList.remove('open');
    }

    // Set composer meta
    selectedBadge.className = `context-badge ${release.category.toLowerCase()}`;
    selectedBadge.textContent = release.category;
    selectedDate.textContent = release.date;
    selectedContentPreview.innerHTML = release.body_html || `<p>${release.body_text}</p>`;
    
    const docUrl = release.link || 'https://cloud.google.com/bigquery/docs/release-notes';
    selectedLink.href = docUrl;

    // Smart Tweet Drafting Logic
    // Compute prefix based on category
    let prefix = "";
    if (release.category === "Feature") {
        prefix = "🚀 New BigQuery Feature";
    } else if (release.category === "Announcement") {
        prefix = "📢 BigQuery Announcement";
    } else if (release.category === "Issue") {
        prefix = "⚠️ BigQuery Alert";
    } else if (release.category === "Changed") {
        prefix = "🔧 BigQuery Change";
    } else if (release.category === "Deprecated") {
        prefix = "🚫 BigQuery Deprecation";
    } else {
        prefix = "💡 BigQuery Update";
    }

    prefix += ` (${release.date}): `;
    
    // Append tags and link details
    const hashtagText = "\n\n#BigQuery #GoogleCloud #DataAnalytics";
    const readMoreText = `\nRelease details: ${docUrl}`;
    
    // X has a strict 280-character limit
    // Total character budget for the body text
    const totalExtraLength = prefix.length + readMoreText.length + hashtagText.length;
    const maxBodyTextLength = 280 - totalExtraLength;
    
    let bodySnippet = release.body_text;
    if (bodySnippet.length > maxBodyTextLength) {
        bodySnippet = bodySnippet.substring(0, maxBodyTextLength - 3) + "...";
    }

    const initialTweetText = `${prefix}${bodySnippet}${readMoreText}${hashtagText}`;
    
    // Load into Editor
    tweetTextarea.value = initialTweetText;
    
    // Live update composer character counts and mock previews
    updateTweetEditorState();
    
    // Focus Editor on desktop
    if (window.innerWidth > 1100) {
        tweetTextarea.focus();
    }
}

// Update character limits, meters, and mock UI cards
function updateTweetEditorState() {
    const text = tweetTextarea.value;
    const len = text.length;
    const limit = 280;
    
    charCountSpan.textContent = len;
    
    // Meter indicator progress ring Math
    const percentage = Math.min(100, (len / limit) * 100);
    const offset = circumference - (percentage / 100) * circumference;
    charProgressCircle.style.strokeDashoffset = offset;
    
    // Colors & warning classes based on usage
    charCountSpan.className = 'char-counter';
    charProgressCircle.style.stroke = 'var(--google-blue)';
    
    if (len >= 260 && len < 280) {
        charCountSpan.classList.add('warning');
        charProgressCircle.style.stroke = 'var(--google-yellow)';
    } else if (len >= 280) {
        charCountSpan.classList.add('exceeded');
        charProgressCircle.style.stroke = 'var(--google-red)';
    }

    // Toggle button active states
    tweetBtn.disabled = len > limit || len === 0;

    // Render Preview
    tweetPreviewText.textContent = text || 'Draft text will show up here.';
    
    // Render time string
    const current = new Date();
    tweetPreviewTime.textContent = current.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Copy Tweet text to clipboard
async function copyTweetToClipboard() {
    const text = tweetTextarea.value;
    if (!text) return;

    try {
        await navigator.clipboard.writeText(text);
        showToast('Tweet copied to clipboard!');
        
        // Pulse copy button feedback
        copyTweetBtn.innerHTML = '<i class="fa-solid fa-check"></i> <span>Copied!</span>';
        copyTweetBtn.style.borderColor = 'var(--google-green)';
        copyTweetBtn.style.color = 'var(--category-feature)';
        
        setTimeout(() => {
            copyTweetBtn.innerHTML = '<i class="fa-regular fa-copy"></i> <span>Copy Text</span>';
            copyTweetBtn.style.borderColor = 'var(--border-color)';
            copyTweetBtn.style.color = 'var(--text-primary)';
        }, 2000);
    } catch (err) {
        console.error('Clipboard error:', err);
        showToast('Failed to copy to clipboard', 'error');
    }
}

// Post Tweet directly to X via intent endpoint
function postTweetToX() {
    const text = tweetTextarea.value;
    if (!text || text.length > 280) return;

    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    
    // Open in standard centered popup window
    const width = 550;
    const height = 420;
    const left = (window.screen.width - width) / 2;
    const top = (window.screen.height - height) / 2;
    
    window.open(
        intentUrl, 
        'TweetToX', 
        `width=${width},height=${height},top=${top},left=${left},resizable=yes,scrollbars=yes`
    );
}

// Show Alert Toast
function showToast(message, type = 'success') {
    toastMessage.textContent = message;
    
    if (type === 'error') {
        toastIcon.className = 'fa-solid fa-circle-exclamation toast-icon error';
    } else {
        toastIcon.className = 'fa-solid fa-circle-check toast-icon';
    }

    toast.classList.add('show');
    
    // Auto fadeout toast
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3500);
}
