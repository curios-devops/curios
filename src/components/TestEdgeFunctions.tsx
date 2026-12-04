
import { useState } from 'react';
import { braveSearchTool } from '../commonService/searchTools/braveSearchTool';
import { env } from '../config/env';

const SUPABASE_URL = env.supabase.url;
const SUPABASE_ANON_KEY = env.supabase.anonKey;

export default function TestEdgeFunctions() {
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);

  const handleTest = async (type: 'key' | 'openai' | 'brave' | 'brave-multi' | 'apify' | 'apify-images' | 'searxng' | 'tavily' | 'brave-agent') => {
    if (type === 'brave-agent') {
      setLoading(true);
      setResult('Testing braveSearchTool with query "Cat"...\n\nCheck console for detailed logs.');
      try {
        console.log('🧪 [TEST] Starting braveSearchTool("Cat")...');
        const braveResult = await braveSearchTool('Cat');
        
        console.log('🧪 [TEST] Result received:', {
          webCount: braveResult.web?.length || 0,
          imagesCount: braveResult.images?.length || 0,
          newsCount: braveResult.news?.length || 0,
          videosCount: braveResult.videos?.length || 0,
          firstWebTitle: braveResult.web?.[0]?.title || 'NONE',
          firstImageUrl: braveResult.images?.[0]?.url || 'NONE'
        });
        
        // Show only first 4 results of each type for readability
        const simplifiedResult = {
          web: braveResult.web?.slice(0, 4) || [],
          images: braveResult.images?.slice(0, 4) || [],
          news: braveResult.news?.slice(0, 4) || [],
          videos: braveResult.videos?.slice(0, 4) || [],
          counts: {
            web: braveResult.web?.length || 0,
            images: braveResult.images?.length || 0,
            news: braveResult.news?.length || 0,
            videos: braveResult.videos?.length || 0
          }
        };
        
        setResult('✅ braveSearchTool("Cat") SUCCESS!\n\nFirst 4 results of each type:\n' + JSON.stringify(simplifiedResult, null, 2));
      } catch (err) {
        console.error('🧪 [TEST] Error:', err);
        setResult('❌ braveSearchTool("Cat") ERROR:\n' + (err instanceof Error ? err.message : String(err)));
      } finally {
        setLoading(false);
      }
      return;
    }
    setLoading(true);
    setResult('');
    try {
      let res, text, data;
      if (type === 'key') {
        setResult('Direct key inspection is disabled: provider secrets stay server-side in Supabase Edge Functions.');
      } else if (type === 'openai') {
        res = await fetch(`${SUPABASE_URL}/functions/v1/fetch-openai`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ prompt: 'Write a one-sentence bedtime story about a unicorn.' })
        });
        text = await res.text();
        data = JSON.parse(text);
        setResult(data.text ? `OpenAI response:\n${data.text}` : `OpenAI call failed.\n${JSON.stringify(data, null, 2)}`);
      } else if (type === 'brave') {
        res = await fetch(`${SUPABASE_URL}/functions/v1/brave-web-search`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ query: 'cat' })
        });
        text = await res.text();
        data = JSON.parse(text);
        setResult(`Brave Web Search (text only) response:\n${JSON.stringify(data, null, 2)}`);
      } else if (type === 'brave-multi') {
        // Test brave-search function (returns web, images, news, videos)
        res = await fetch(`${SUPABASE_URL}/functions/v1/brave-search`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ 
            query: 'dog',
            types: ['web', 'images', 'news', 'videos']
          })
        });
        text = await res.text();
        data = JSON.parse(text);
        
        // Format results summary
        const summary = {
          query: data.query,
          webResults: data.results?.web?.results?.length || 0,
          imageResults: data.results?.images?.results?.length || 0,
          newsResults: data.results?.news?.results?.length || 0,
          videoResults: data.results?.videos?.results?.length || 0,
          errors: data.errors,
          fullResponse: data
        };
        
        setResult(`Brave Multi-Type Search (web + images + news + videos) response:\n${JSON.stringify(summary, null, 2)}`);
      } else if (type === 'apify') {
        setResult('Direct client-side Apify calls are disabled: provider API keys must stay server-side in Edge Functions.');
      } else if (type === 'apify-images') {
        setResult('Direct client-side Apify image calls are disabled: provider API keys must stay server-side in Edge Functions.');
      } else if (type === 'searxng') {
        setResult('Direct client-side RapidAPI/SearXNG calls are disabled: provider API keys must stay server-side in Edge Functions.');
      } else if (type === 'tavily') {
        // Test Tavily search directly through the search service
        try {
          // Import and use the tavilySearch function
          const { tavilySearch } = await import('../commonService/searchTools/tavily.ts');
          setResult('Hello World! Testing Tavily search for "cat"...\n\nSearching...');
          
          const searchResults = await tavilySearch('cat');
          setResult(`Tavily Search Hello World response for "cat":\n${JSON.stringify(searchResults, null, 2)}`);
        } catch (err) {
          setResult('Tavily test error: ' + (err instanceof Error ? err.message : err));
        }
      }
    } catch (err) {
      setResult(`Error: ${err instanceof Error ? err.message : err}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ fontFamily: 'sans-serif', margin: '2em' }}>
      <h2>Test Supabase Edge Functions (React)</h2>
      <div style={{ marginBottom: '1em' }}>
        <button onClick={() => handleTest('key')} disabled={loading} style={{ marginRight: 8, marginBottom: 8 }}>Test OPENAI_API_KEY</button>
        <button onClick={() => handleTest('openai')} disabled={loading} style={{ marginRight: 8, marginBottom: 8 }}>Test OpenAI Call</button>
      </div>
      <div style={{ marginBottom: '1em' }}>
        <button onClick={() => handleTest('brave')} disabled={loading} style={{ marginRight: 8, marginBottom: 8 }}>Test Brave Web Search (text only)</button>
        <button onClick={() => handleTest('brave-multi')} disabled={loading} style={{ marginRight: 8, marginBottom: 8 }}>Test Brave Multi-Type (web+images+news+videos)</button>
      </div>
      <div style={{ marginBottom: '1em' }}>
        <button onClick={() => handleTest('apify')} disabled={loading} style={{ marginRight: 8, marginBottom: 8 }}>Test Apify Search (cat)</button>
        <button onClick={() => handleTest('apify-images')} disabled={loading} style={{ marginRight: 8, marginBottom: 8 }}>Test Apify with Images (cute cats)</button>
      </div>
      <div style={{ marginBottom: '1em' }}>
        <button onClick={() => handleTest('searxng')} disabled={loading} style={{ marginRight: 8, marginBottom: 8 }}>Test SearxNG Search (dog)</button>
        <button onClick={() => handleTest('tavily')} disabled={loading} style={{ marginBottom: 8 }}>Test Tavily Search (cat)</button>
      </div>
  <button onClick={() => handleTest('brave-agent')} disabled={loading} style={{ marginRight: 8, marginBottom: 8, background: '#e0f7fa' }}>Test braveSearchTool ("Cat") [Agent Format]</button>
  <pre style={{ marginTop: '1em', padding: '1em', background: '#f6f6f6', borderRadius: 6, overflow: 'auto', maxHeight: '600px' }}>{result}</pre>
    </div>
  );
}
