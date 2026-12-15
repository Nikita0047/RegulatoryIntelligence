import streamlit as st
import json
import os
from pathlib import Path
from datetime import datetime, timedelta
import pandas as pd

# 1. Page Configuration (Clean, SaaS look)
st.set_page_config(page_title="Regulatory Intelligence", page_icon="🌐", layout="wide", initial_sidebar_state="collapsed")

# Custom CSS to force a clean, premium SaaS look
st.markdown("""
<style>
    /* Clean background and typography */
    .stApp { background-color: #f8fafc; font-family: 'Inter', sans-serif; }
    
    /* Premium Card Styling */
    div[data-testid="stVerticalBlock"] > div {
        background-color: #ffffff;
        border-radius: 12px;
        padding: 1.5rem;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03);
        border: 1px solid #e2e8f0;
    }
    
    /* Remove padding from the main layout */
    .block-container { padding-top: 2rem; padding-bottom: 2rem; max-width: 1400px; }
    
    /* Typography styling */
    h1 { color: #0f172a; font-weight: 700; font-size: 2.2rem !important; }
    h2 { color: #334155; font-weight: 600; font-size: 1.4rem !important; }
    p { color: #64748b; }
    
    /* Metric styling */
    div[data-testid="stMetricValue"] > div { color: #0f172a !important; font-size: 2rem !important; font-weight: 700 !important; }
    div[data-testid="stMetricLabel"] > div { color: #64748b !important; font-size: 0.9rem !important; }
    
    /* Impact Badges */
    .badge-high { background-color: #fee2e2; color: #dc2626; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: 600; }
    .badge-medium { background-color: #fef3c7; color: #d97706; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: 600; }
    .badge-low { background-color: #dcfce7; color: #16a34a; padding: 4px 8px; border-radius: 4px; font-size: 0.75rem; font-weight: 600; }
</style>
""", unsafe_allow_html=True)

# 2. The 13 Categories with Icons
CATEGORIES = {
    "Clinical Trials": "🧪", "Pharmaceuticals": "💊", "Medical Devices & IVDs": "🩺",
    "Biotechnology": "🧬", "Biosimilars": "🔬", "Biologics": "🦠", "Vaccines": "💉",
    "GMP & Data Integrity": "🏭", "GLP": "🔬", "Pharmacovigilance": "⚠️",
    "Materiovigilance": "🩹", "Food & Nutraceuticals": "🥗", "Animal Health": "🐕"
}

# 3. Load Data (Connecting to your local JSON folders)
REVIEWS_DIR = Path("./store/reviews")

@st.cache_data(ttl=60)
def load_data():
    reviews = []
    if not REVIEWS_DIR.exists():
        return reviews
    for file_path in sorted(REVIEWS_DIR.glob("*.json"), key=os.path.getmtime, reverse=True):
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                data['_filename'] = file_path.name
                # Parse date for filtering
                if "reviewed_at" in data:
                    data["_parsed_date"] = datetime.fromisoformat(data["reviewed_at"].split(".")[0])
                reviews.append(data)
        except Exception:
            pass
    return reviews

reviews = load_data()

# --- UI START ---

# 4. Header Section
col_head1, col_head2 = st.columns([3, 1])
with col_head1:
    st.title("🌐 Regulatory Intelligence")
    st.markdown("Track global regulatory updates, notifications, and compliance changes.")
with col_head2:
    st.write("") # spacing
    st.write("")
    last_sync = max([r.get("_parsed_date", datetime.now()) for r in reviews]) if reviews else "N/A"
    st.caption(f"🕒 Last Sync: {last_sync.strftime('%Y-%m-%d %H:%M') if isinstance(last_sync, datetime) else last_sync}")
    if st.button("🔄 Refresh Data", use_container_width=True):
        st.cache_data.clear()
        st.rerun()

st.markdown("---")

# 5. Global Summary Statistics
total_docs = sum(len(r.get("ai", {}).get("documents", [])) for r in reviews)
high_impact = sum(1 for r in reviews for d in r.get("ai", {}).get("documents", []) if d.get("impact_rating") == "High")
new_today = sum(1 for r in reviews if r.get("_parsed_date", datetime.now()).date() == datetime.now().date())

m1, m2, m3, m4 = st.columns(4)
m1.metric("Total Updates", total_docs)
m2.metric("New Today", new_today)
m3.metric("High Impact", high_impact)
m4.metric("Active Categories", len([c for c in CATEGORIES if any(c in str(r).lower() for r in reviews)]))

st.markdown("---")

# 6. Category Grid Layout
st.subheader("Regulatory Categories")
st.markdown("Select a category to view detailed regulatory updates.")

# Create a 3-column grid
cols = st.columns(3)

# We need to loop through categories and place them in the columns
for i, (cat_name, cat_icon) in enumerate(CATEGORIES.items()):
    col = cols[i % 3]
    
    # Filter reviews for this category (Basic string matching since AI output might vary)
    cat_reviews = []
    for r in reviews:
        docs = r.get("ai", {}).get("documents", [])
        if any(cat_name.split(" ")[0].lower() in str(d).lower() for d in docs):
            cat_reviews.append(r)
            
    total_count = sum(len(r.get("ai", {}).get("documents", [])) for r in cat_reviews)
    
    # Determine highest impact for the card
    cat_high = sum(1 for r in cat_reviews for d in r.get("ai", {}).get("documents", []) if d.get("impact_rating") == "High")
    badge_class = "badge-high" if cat_high > 0 else "badge-low"
    badge_text = f"{cat_high} High Impact" if cat_high > 0 else "No High Impact"

    with col:
        with st.container():
            # Card Header
            st.markdown(f"### {cat_icon} {cat_name}")
            st.markdown(f"**{total_count}** Regulatory Updates")
            
            # Impact Badge
            st.markdown(f'<span class="{badge_class}">{badge_text}</span>', unsafe_allow_html=True)
            
            st.write("") # Spacing
            
            # Preview of latest item
            if cat_reviews:
                latest = cat_reviews[0]
                latest_doc = latest.get("ai", {}).get("documents", [{}])[0]
                title = latest_doc.get("title", "Document Update")
                st.caption(f"📄 {title[:70]}..." if len(title) > 70 else f"📄 {title}")
            else:
                st.caption("📄 No recent updates.")
                
            # Button to open detailed view
            if st.button(f"View {cat_name} →", key=f"btn_{cat_name}", use_container_width=True):
                st.session_state.viewing_category = cat_name

st.markdown("---")

# 7. Detailed Category View
if "viewing_category" in st.session_state:
    active_cat = st.session_state.viewing_category
    
    st.subheader(f"📂 Detailed View: {active_cat}")
    
    # Close button
    if st.button("✖ Close Detailed View"):
        del st.session_state.viewing_category
        st.rerun()
        
    # Filters for detailed view
    f_col1, f_col2, f_col3 = st.columns(3)
    with f_col1:
        time_filter = st.selectbox("Timeframe", ["All Time", "Last 24 Hours", "Last 7 Days", "Last 30 Days"])
    with f_col2:
        impact_filter = st.multiselect("Impact Level", ["High", "Medium", "Low", "Informational"])
        
    # Filter data
    filtered_data = []
    for r in reviews:
        # Basic category match
        if active_cat.split(" ")[0].lower() not in str(r).lower():
            continue
            
        # Date filter
        if time_filter != "All Time" and "_parsed_date" in r:
            days = 1 if "24" in time_filter else 7 if "7" in time_filter else 30
            if (datetime.now() - r["_parsed_date"]).days > days:
                continue
                
        # Impact filter
        docs = r.get("ai", {}).get("documents", [])
        if impact_filter:
            if not any(d.get("impact_rating") in impact_filter for d in docs):
                continue
                
        filtered_data.append(r)

    # Display detailed results
    if not filtered_data:
        st.info("No updates match your current filters for this category.")
    else:
        for review in filtered_data:
            doc = review.get("ai", {}).get("documents", [{}])[0]
            impact = doc.get("impact_rating", "Informational")
            
            # Visual Impact Badge
            if impact == "High": badge = "🔴 High"
            elif impact == "Medium": badge = "🟡 Medium"
            elif impact == "Low": badge = "🟢 Low"
            else: badge = "⚪ Info"

            with st.expander(f"{badge} | {doc.get('title', 'Untitled Document')}"):
                st.markdown(f"**Authority:** {review.get('source_page', 'Unknown')}")
                st.markdown(f"**Date:** {review.get('reviewed_at', '')[:10]}")
                st.markdown(f"**AI Summary:** {review.get('ai', {}).get('summary', 'No summary.')}")
                
                if doc.get("url"):
                    st.markdown(f"🔗 [View Original Source]({doc.get('url')})")