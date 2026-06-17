import urllib.request
import xml.etree.ElementTree as ET
import re
import html
import hashlib
import time
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# Simple in-memory cache
cache = {
    "data": None,
    "last_updated": 0,
    "ttl": 300 # 5 minutes cache TTL
}

def clean_html_tags(html_str):
    """Strip HTML tags and decode HTML entities to get clean text for tweets/summaries."""
    # Convert list items to formatted lines or spaces
    text = re.sub(r'<li>', '• ', html_str)
    text = re.sub(r'</li>', '\n', text)
    text = re.sub(r'<p>', '', text)
    text = re.sub(r'</p>', '\n\n', text)
    text = re.sub(r'<br\s*/?>', '\n', text)
    
    # Strip all other HTML tags
    text = re.sub(r'<[^>]+>', '', text)
    # Decode HTML entities (e.g. &amp;, &quot;, &#39;)
    text = html.unescape(text)
    # Collapse multiple newlines and spaces
    text = re.sub(r'\n{3,}', '\n\n', text)
    text = re.sub(r'[ \t]+', ' ', text)
    return text.strip()

def fetch_and_parse_feed():
    """Fetches the Atom feed and parses it into structured release note updates."""
    try:
        req = urllib.request.Request(
            FEED_URL, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
        )
        with urllib.request.urlopen(req, timeout=15) as response:
            xml_data = response.read()
            
        root = ET.fromstring(xml_data)
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        updates = []
        
        for entry_el in root.findall('atom:entry', ns):
            title_el = entry_el.find('atom:title', ns)
            date_str = title_el.text.strip() if title_el is not None else "Unknown Date"
            
            updated_el = entry_el.find('atom:updated', ns)
            updated_str = updated_el.text.strip() if updated_el is not None else ""
            
            link_el = entry_el.find('atom:link', ns)
            link_str = ""
            if link_el is not None:
                link_str = link_el.attrib.get('href', '')
                
            content_el = entry_el.find('atom:content', ns)
            content_html = content_el.text if content_el is not None else ""
            
            # Split content html by <h3>
            parts = re.split(r'(<h3>.*?</h3>)', content_html, flags=re.DOTALL)
            
            if len(parts) <= 1:
                # No <h3> tags, single update block
                body_html = content_html.strip()
                body_text = clean_html_tags(body_html)
                
                # Create a unique ID using a hash of the content
                unique_hash = hashlib.md5(f"{date_str}-{body_text[:100]}".encode('utf-8')).hexdigest()
                
                updates.append({
                    "id": unique_hash,
                    "date": date_str,
                    "updated": updated_str,
                    "link": link_str,
                    "category": "General",
                    "body_html": body_html,
                    "body_text": body_text
                })
            else:
                # Multiple updates in this entry
                for i in range(1, len(parts), 2):
                    h3_tag = parts[i]
                    body_content = parts[i+1] if i+1 < len(parts) else ""
                    
                    category_match = re.search(r'<h3>(.*?)</h3>', h3_tag)
                    category = category_match.group(1).strip() if category_match else "General"
                    
                    body_html = body_content.strip()
                    body_text = clean_html_tags(body_html)
                    
                    # Create a unique ID using a hash of the content
                    unique_hash = hashlib.md5(f"{date_str}-{category}-{body_text[:100]}".encode('utf-8')).hexdigest()
                    
                    updates.append({
                        "id": unique_hash,
                        "date": date_str,
                        "updated": updated_str,
                        "link": link_str,
                        "category": category,
                        "body_html": body_html,
                        "body_text": body_text
                    })
                    
        return updates, None
    except Exception as e:
        return None, str(e)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    bypass_cache = request.args.get('refresh', 'false').lower() == 'true'
    current_time = time.time()
    
    # Check if cache is valid and we're not bypassing
    if not bypass_cache and cache["data"] is not None and (current_time - cache["last_updated"] < cache["ttl"]):
        return jsonify({
            "success": True,
            "source": "cache",
            "last_updated": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache["last_updated"])),
            "data": cache["data"]
        })
        
    # Fetch fresh data
    data, error = fetch_and_parse_feed()
    if error:
        # If fetch fails but we have cached data, return cached data with warning
        if cache["data"] is not None:
            return jsonify({
                "success": True,
                "source": "cache_fallback",
                "warning": f"Failed to fetch fresh data: {error}. Serving cached version.",
                "last_updated": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache["last_updated"])),
                "data": cache["data"]
            })
        return jsonify({
            "success": False,
            "error": f"Failed to fetch feed: {error}"
        }), 500
        
    # Update cache
    cache["data"] = data
    cache["last_updated"] = current_time
    
    return jsonify({
        "success": True,
        "source": "network",
        "last_updated": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(current_time)),
        "data": data
    })

if __name__ == '__main__':
    app.run(debug=True, host='127.0.0.1', port=5000)
