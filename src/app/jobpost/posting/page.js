"use client";
import { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect } from "react";
import { useVirtualizer, defaultRangeExtractor } from "@tanstack/react-virtual";
import Image from "next/image";
import {
  Calendar, User, Briefcase, FileText, CheckCircle,
  X, ExternalLink, Clock, Building2, MapPin, Download,Search,
  Globe, Link as LinkIcon, PlusCircle, Trash2, PlayCircle, PauseCircle,Phone,
  Database, BarChart2, Edit2, Loader2 // Naye icons CV tracking ke liye + Loader2
} from "lucide-react";
import * as API from '@/lib/api-client';
const POSTING_SKELETON = "bg-gray-200 rounded motion-safe:animate-pulse";

function PostingStatValue({ loading, children }) {
  return (
    <span className="inline-flex h-7 min-w-[4ch] items-center justify-center align-top">
      {loading ? (
        <span aria-hidden="true" className={`${POSTING_SKELETON} block h-5 w-full`} />
      ) : children}
    </span>
  );
}

function PostingTableHead({ headRef }) {
  return (
    <thead ref={headRef} className="bg-[#103c7f] text-white text-[11px] font-bold uppercase tracking-wider sticky top-0 z-10">
        <tr>
            <th className="p-4 border-r border-blue-800">Received Date</th>
            <th className="p-4 border-r border-blue-800">Sector / CRM</th>
            <th className="p-4 border-r border-blue-800">Client</th>
            <th className="p-4 border-r border-blue-800 w-1/4">Profile</th>
            <th className="p-4 border-r border-blue-800 text-center">JD</th>
            <th className="p-4 border-r border-blue-800 text-center">Status</th>
            <th className="p-4 border-r border-blue-800 text-center">Tracking</th>
            <th className="p-4 text-center">Data Received</th>
        </tr>
    </thead>
  );
}

function PostingLoadingTable() {
  const shapes = [
    "h-3 w-20", "h-3 w-20", "h-3 w-4/5", "h-3 w-4/5",
    "h-7 w-14", "h-6 w-20", "h-8 w-32", "h-16 w-28",
  ];
  return (
    <>
      <span role="status" className="sr-only print:hidden">Loading postings...</span>
      <div aria-busy="true"
        className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm print:hidden">
        <div className="overflow-x-auto">
          <table aria-hidden="true" className="w-full text-left border-collapse min-w-[1000px]">
            <PostingTableHead />
            <tbody className="divide-y divide-gray-100">
              {Array.from({ length: 8 }, (_, row) => (
                <tr key={row} className="h-[100px]">
                  {shapes.map((shape, column) => (
                    <td key={column} className={`p-2 ${column < 7 ? "border-r border-gray-100" : ""}`}>
                      <span className={`${POSTING_SKELETON} block max-w-full ${shape} ${column >= 4 ? "mx-auto" : ""}`} />
                      {(column === 1 || column === 3) && (
                        <span className={`${POSTING_SKELETON} block h-2 w-3/5 mt-2`} />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

export default function JobPosterPanel() {
  
  // --- STATE ---
  const [postings, setPostings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const tableRef = useRef(null);
  const tableHeadRef = useRef(null);
  const horizontalScrollRef = useRef(null);
  const pageHeaderRef = useRef(null);
  const focusFrameRef = useRef(null);
  const [focusedPostingKey, setFocusedPostingKey] = useState(null);
  const [pendingFocus, setPendingFocus] = useState(null);
  const [tableGeometry, setTableGeometry] = useState({ scrollMargin: 0, headerHeight: 0 });
  const [columnLayout, setColumnLayout] = useState(null);

  // Fetch JDs from API
  useEffect(() => {
    fetchJDs();
  }, []);

  // Retry on error
  useEffect(() => {
    if (error && !loading) {
      const timer = setTimeout(() => {
    
        fetchJDs();
      }, 5000); // Retry after 5 seconds

      return () => clearTimeout(timer);
    }
  }, [error, loading]);

  const fetchJDs = async () => {
    try {
      setError(null);
      const response = await API.apiGet('/api/jobpost/posting');
      const data = await response.json();
      

      if (!response.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }

      if (data.error) throw new Error(data.error);

      // Ensure data.data is always an array
      const postingsData = data.data || [];
      setPostings(Array.isArray(postingsData) ? postingsData : []);
    } catch (error) {
      console.error('Error fetching JDs:', error);
      setError(error.message);
      setPostings([]);
    } finally {
      setLoading(false);
    }
  };

  // --- STATE ---
  const [selectedJD, setSelectedJD] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isManageModalOpen, setIsManageModalOpen] = useState(false);
  const [isDataModalOpen, setIsDataModalOpen] = useState(false); // Modal state for CV tracking
  const [editingLog, setEditingLog] = useState(null); // For editing CV log

   // New Link Form State
   const getTodayDate = () => new Date().toISOString().split('T')[0];
   const initialLinkForm = { platform: "Indeed", live_url: "", postedOn: getTodayDate() };
   const [newLink, setNewLink] = useState(initialLinkForm);
   const [isSavingLink, setIsSavingLink] = useState(false);

  // New CV Log Form State
  const initialLogForm = { date: getTodayDate(), platform: "Indeed", count: "", callingCount: "" };
  const [newLog, setNewLog] = useState(initialLogForm);

  const platformOptions = [
    { label: "Indeed", value: "Indeed" },
    { label: "Naukri", value: "Naukri.com" }
  ];

  // --- HANDLERS ---
  const handleViewJD = (job) => {
      setSelectedJD(job);
      setIsPreviewOpen(true);
  };

  const handleOpenManage = (job) => {
      setSelectedJD(job);
      setIsManageModalOpen(true);
      setNewLink(initialLinkForm);
  };

  // Open CV Data Log Modal
  const handleOpenDataLog = (job) => { 
      setSelectedJD(job); 
      setIsDataModalOpen(true); 
      setNewLog(initialLogForm); 
  };

  // Add new link to a JD
  const handleAddLink = async () => {
      if(!newLink.live_url) return alert("Please enter the proof link!");
      setIsSavingLink(true);

      const session = JSON.parse(localStorage.getItem('session') || '{}');

      // Get user_id from session or decode from token
      let userId = session.user_id || session.id;

      // If not in session, try to get from API
      if (!userId && session.access_token) {
          try {
          const userResponse = await API.apiGet('/api/auth/get-current-user');
              const userData = await userResponse.json();
              userId = userData.user_id || userData.id;
          } catch (e) {
              console.error('Error getting user:', e);
          }
      }

      if (!userId) {
          alert('User not found. Please login again.');
          setIsSavingLink(false);
          return;
      }

      // Determine API base based on sector
      const apiBase = selectedJD.job_type === 'corporate' ? '/api/corporate/crm/jd' : '/api/domestic/crm/jd';
      
      try {
          const response = await API.apiPost(`${apiBase}/job-postings`, {         
                   jd_id: selectedJD.id,
                   user_id: userId,
                   platform: newLink.platform,
                   live_url: newLink.live_url,
                   current_stage: "Open",
                   posted_on: newLink.postedOn      
          });

          const result = await response.json();

          if (result.error) {
              alert('Error saving posting: ' + result.error);
              setIsSavingLink(false);
              return;
          }

          // Refresh the job postings list
          fetchJDs();

          // Reset form and show success
          setNewLink(initialLinkForm);
          alert('Posting saved successfully!');

          // Close the modal and reopen to refresh
          setIsManageModalOpen(false);
          setTimeout(async () => {
              const response = await API.apiGet('/api/jobpost/posting');
      const freshData = await response.json();
        
              
            const updatedPost = freshData.data.find(
  p => p.id === selectedJD.id
);
              if (updatedPost) {
                  setSelectedJD(updatedPost);
                  setPostings(freshData);
              }
              setIsManageModalOpen(true);
          }, 100);
      } catch (error) {
          console.error('Error saving posting:', error);
          alert('Error saving posting');
      } finally {
          setIsSavingLink(false);
      }
  };

  // Toggle Stage (Active <-> Paused)
  const handleToggleStage = async (linkId, currentStage) => {
      const newStage = currentStage === "Active" ? "Paused" : "Active";
      
      // Determine API base based on sector
      const apiBase = selectedJD.sector === 'Corporate' ? '/api/corporate/crm/jd' : '/api/domestic/crm/jd';
      
      // Update in database
      try {
          const session = JSON.parse(localStorage.getItem('session') || '{}');
          const response = await API.apiPut(`${apiBase}/job-postings`, {
                  id: linkId,
                  current_stage: newStage            
          });
          
          const result = await response.json();
          
          if (result.error) {
              alert('Error updating stage: ' + result.error);
              return;
          }
          
          // Update local state
          const updatedJob = {
              ...selectedJD,
              publishingDetails: selectedJD.publishingDetails.map(pub =>
                  pub.id === linkId ? { ...pub, stage: newStage } : pub
              )
          };
           fetchJDs();

          setPostings(Array.isArray(postings) ? postings.map(post => post.jd_id === selectedJD.id ? updatedJob : post) : []);
          setSelectedJD(updatedJob);
      } catch (error) {
          console.error('Error toggling stage:', error);
          alert('Error updating stage');
      }
  };

  // Delete Link
  const handleDeleteLink = async (linkId) => {
      if(!confirm("Are you sure you want to delete this link?")) return;

      // Determine API base based on sector
      const apiBase = selectedJD.sector === 'Corporate' ? '/api/corporate/crm/jd' : '/api/domestic/crm/jd';
      
      // Delete from database
      try {
         const response = await API.apiDelete(`${apiBase}/job-postings?id=${linkId}`);
          
          const result = await response.json();
          
          if (result.error) {
              alert('Error deleting link: ' + result.error);
              return;
          }
          
          // Update local state
          const updatedJob = {
              ...selectedJD,
              publishingDetails: selectedJD.publishingDetails.filter(pub => pub.id !== linkId)
          };

          setPostings(Array.isArray(postings) ? postings.map(post => post.jd_id === selectedJD.id ? updatedJob : post) : []);
          setSelectedJD(updatedJob);
      } catch (error) {
          console.error('Error deleting link:', error);
          alert('Error deleting link');
      }
  };

  // Add CV Data Log
  const handleAddLog = async () => {
      if(!newLog.count || newLog.count <= 0) return alert("Please enter a valid CV count!");
      
      // Determine API base based on sector
      const apiBase = selectedJD.job_type === 'corporate' ? '/api/corporate/crm/jd' : '/api/domestic/crm/jd';
      
      // Save to database
      try {
          const response = await API.apiPost(`${apiBase}/posting-data`, {
                  jd_id: selectedJD.id,
                  date: newLog.date,
                  platform: newLog.platform,
                  cv_received: parseInt(newLog.count),
                  calls_done: parseInt(newLog.callingCount) || 0             
          });
          
          const result = await response.json();
          
          if (result.error) {
              alert('Error saving data: ' + result.error);
              return;
          }
          
          // Refresh the job postings list to get updated cvLogs
          fetchJDs();
          
          setNewLog(initialLogForm); 
          alert('Data saved successfully!');
          
          // Close and reopen modal to refresh
          setIsDataModalOpen(false);
          setTimeout(async () => {
              const response = await API.apiGet('/api/jobpost/posting');
      const freshData = await response.json();
             
                            

            const updatedPost = freshData.data.find(
  p => p.id === selectedJD.id
);
              if (updatedPost) {
                  setSelectedJD(updatedPost);
                  setPostings(freshData.data);
              }
              setIsDataModalOpen(true);
          }, 100);
      } catch (error) {
          console.error('Error saving CV data:', error);
          alert('Error saving data');
      }
  };

  // Edit CV Data Log
  const handleEditLog = (log) => {
      setEditingLog(log);
      setNewLog({
          date: log.date,
          platform: log.platform,
          count: log.count.toString(),
          callingCount: log.callingCount ? log.callingCount.toString() : ""
      });
  };

  // Update CV Data Log
  const handleUpdateLog = async () => {
      if(!newLog.count || newLog.count <= 0) return alert("Please enter a valid CV count!");
      
      // Determine API base based on sector
      const apiBase = selectedJD.job_type === 'corporate' ? '/api/corporate/crm/jd' : '/api/domestic/crm/jd';
      
      try {
        
          const response = await API.apiPut(`${apiBase}/posting-data`, {
              id: editingLog.id,
              date: newLog.date,
              platform: newLog.platform,
              cv_received: parseInt(newLog.count),
                  calls_done: parseInt(newLog.callingCount) || 0
            
          });
          
          const result = await response.json();
          
          if (result.error) {
              alert('Error updating data: ' + result.error);
              return;
          }
          
          // Refresh
          fetchJDs();
          
          setNewLog(initialLogForm);
          setEditingLog(null);
          alert('Data updated successfully!');
          
          setIsDataModalOpen(false);
//           setTimeout(async () => {
//               const session = JSON.parse(localStorage.getItem('session') || '{}');
//               const response = await fetch('/api/jobpost/posting', {
//                   headers: { 'Authorization': `Bearer ${session.access_token}` }
//               });
//               const freshData = await response.json();
//                             console.log("Fresh data after adding link:", freshData);

//               const updatedPost = freshData.data.find(
//           p => p.id === selectedJD.id
// );
//               if (updatedPost) {
//                   setSelectedJD(updatedPost);
//                   setPostings(freshData);
//               }
//               setIsDataModalOpen(true);
//           }, 100);
      } catch (error) {
          console.error('Error updating CV data:', error);
          alert('Error updating data');
      }
  };

  // Cancel Edit
  const handleCancelEdit = () => {
      setEditingLog(null);
      setNewLog(initialLogForm);
  };

  // Delete CV Data Log
  const handleDeleteLog = async (logId) => {
      if(!confirm("Delete this data record?")) return;

      // Determine API base based on sector
      const apiBase = selectedJD.sector === 'Corporate' ? '/api/corporate/crm/jd' : '/api/domestic/crm/jd';
      
      // Delete from database
      try {
         const response = await API.apiDelete(`${apiBase}/posting-data?id=${logId}`);
          
          const result = await response.json();
          
          if (result.error) {
              alert('Error deleting record: ' + result.error);
              return;
          }
          
          // Update local state
          const updatedJob = { ...selectedJD, cvLogs: selectedJD.cvLogs.filter(log => log.id !== logId) };
          setPostings(Array.isArray(postings) ? postings.map(post => post.jd_id === selectedJD.id ? updatedJob : post) : []);
          setSelectedJD(updatedJob);
      } catch (error) {
          console.error('Error deleting CV data:', error);
          alert('Error deleting record');
      }
  };

  const downloadPDF = () => {
      window.print(); 
  };

  // Handle Status Change from dropdown
//   const handleStatusChange = async (jdId, newStatus) => {
//       // Find the posting to get its sector
//       const post = postings.find(p => p.jd_id === jdId);
//       if (!post) return;
      
//       // Determine API base based on sector
//       const apiBase = post.sector === 'Corporate' ? '/api/corporate/crm/jd' : '/api/domestic/crm/jd';
      
//       try {
//           const session = JSON.parse(localStorage.getItem('session') || '{}');
//           const response = await fetch(`${apiBase}?jd_id=${jdId}`, {
//               method: 'PUT',
//               headers: {
//                   'Content-Type': 'application/json',
//                   'Authorization': `Bearer ${session.access_token}`
//               },
//               body: JSON.stringify({ status: newStatus })
//           });
          
//           const result = await response.json();
          
//           if (result.error) {
//               alert('Error updating status: ' + result.error);
//               return;
//           }
          
//           // Update local state
//           setPostings(postings.map(post => 
//               post.jd_id === jdId ? { ...post, jdStatus: newStatus } : post
//           ));
          
//           alert('Status updated to ' + newStatus);
//       } catch (error) {
//           console.error('Error updating status:', error);
//           alert('Error updating status');
//       }
//   };

// Handle Status Change from dropdown
const handleStatusChange = async (jdId, newStatus, jobType) => {
  // Find the posting to get its sector/job_type
  const post = postings.find(p => p.id === jdId);
  if (!post) return;
  
  try {
    const session = JSON.parse(localStorage.getItem('session') || '{}');
    
    // ✅ Call the new unified status API
    const response = await  API.apiPut('/api/jobpost/posting', {
        jd_id: jdId, 
        status: newStatus,
        job_type: jobType || post.job_type // Pass job_type from the post
    
    });
    
    const result = await response.json();
    
    if (result.error) {
      alert('Error updating status: ' + result.error);
      return;
    }
    
    // ✅ Update local state
    setPostings(Array.isArray(postings) ? postings.map(post =>
      post.id === jdId ? { ...post, status: newStatus } : post
    ) : []);
    
    alert('Status updated to ' + newStatus);
  } catch (error) {
    console.error('Error updating status:', error);
    alert('Error updating status');
  }
};

// --- FILTERED POSTINGS ---
  const filteredPostings = useMemo(() => postings.filter(post => {
    const matchesSearch = !searchTerm || 
      post.client_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      post.job_title?.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesDateFrom = !dateFrom || (post.date && post.date >= dateFrom);
    const matchesDateTo = !dateTo || (post.date && post.date <= dateTo);
    
    return matchesSearch && matchesDateFrom && matchesDateTo;
  }), [postings, searchTerm, dateFrom, dateTo]);

  const getPostingKey = useCallback(
    index => `${filteredPostings[index].job_type}:${filteredPostings[index].id}`,
    [filteredPostings]
  );
  const focusedIndex = useMemo(() => filteredPostings.findIndex(
    post => `${post.job_type}:${post.id}` === focusedPostingKey
  ), [filteredPostings, focusedPostingKey]);
  const extractPostingRange = useCallback(range => {
    const indexes = defaultRangeExtractor(range);
    for (const index of [focusedIndex, pendingFocus?.index ?? -1]) {
      if (index >= 0 && index < filteredPostings.length && !indexes.includes(index)) indexes.push(index);
    }
    return indexes.sort((a, b) => a - b);
  }, [focusedIndex, pendingFocus, filteredPostings.length]);
  const rowVirtualizer = useVirtualizer({
    count: filteredPostings.length,
    enabled: !loading && !error,
    getScrollElement: () => tableRef.current?.closest('main') ?? null,
    getItemKey: getPostingKey,
    estimateSize: () => 100,
    overscan: 8,
    scrollMargin: tableGeometry.scrollMargin,
    scrollPaddingStart: tableGeometry.headerHeight,
    rangeExtractor: extractPostingRange,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const totalRowHeight = rowVirtualizer.getTotalSize();

  useLayoutEffect(() => {
    const table = tableRef.current;
    const head = tableHeadRef.current;
    const main = table?.closest('main');
    if (loading || error || !main || !head) return;
    let previousWidth = main.clientWidth;
    const update = () => {
      const headerHeight = head.getBoundingClientRect().height;
      const scrollMargin = table.getBoundingClientRect().top - main.getBoundingClientRect().top -
        main.clientTop + main.scrollTop + headerHeight;
      setTableGeometry(previous => Math.abs(previous.scrollMargin - scrollMargin) < 0.5 &&
        previous.headerHeight === headerHeight ? previous : { scrollMargin, headerHeight });
      if (main.clientWidth !== previousWidth) {
        previousWidth = main.clientWidth;
        rowVirtualizer.measure();
        table.querySelectorAll('tr[data-posting-key]').forEach(row => rowVirtualizer.measureElement(row));
      }
    };
    update();
    const observer = new ResizeObserver(update);
    [main, head, pageHeaderRef.current].filter(Boolean).forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [loading, error, rowVirtualizer]);

  useLayoutEffect(() => {
    if (columnLayout || !virtualRows.length || !tableHeadRef.current) return;
    const widths = Array.from(tableHeadRef.current.rows[0].cells).map(cell => cell.getBoundingClientRect().width);
    const total = widths.reduce((sum, width) => sum + width, 0);
    if (widths.length === 8 && total > 0) {
      setColumnLayout({ widths: widths.map(width => width / total * 100),
        minWidth: total > horizontalScrollRef.current.clientWidth + 1 ? Math.max(1000, total) : 1000 });
    }
  }, [columnLayout, virtualRows.length]);

  useLayoutEffect(() => {
    const main = tableRef.current?.closest('main');
    if (!main) return;
    const maxTop = Math.max(0, main.scrollHeight - main.clientHeight);
    if (main.scrollTop > maxTop) main.scrollTop = maxTop;
  }, [filteredPostings, totalRowHeight]);

  // Keep native Tab navigation within rows; bridge only an unmounted adjacent row.
  const handleVirtualTab = event => {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const row = event.target.closest('tr[data-posting-key]');
    if (!row) return;
    const controls = Array.from(row.querySelectorAll('button:not([disabled]), select:not([disabled])'));
    if (event.target !== controls[event.shiftKey ? 0 : controls.length - 1]) return;
    const index = Number(row.dataset.index) + (event.shiftKey ? -1 : 1);
    if (index < 0 || index >= filteredPostings.length) return;
    const key = getPostingKey(index);
    const mounted = Array.from(tableRef.current.querySelectorAll('tr[data-posting-key]'));
    if (mounted.some(element => element.dataset.postingKey === key)) return;
    event.preventDefault();
    setPendingFocus({ index, key, backwards: event.shiftKey });
    rowVirtualizer.scrollToIndex(index, { align: 'auto', behavior: 'auto' });
  };
  useLayoutEffect(() => {
    if (!pendingFocus) return;
    if (pendingFocus.index >= filteredPostings.length || getPostingKey(pendingFocus.index) !== pendingFocus.key) {
      setPendingFocus(null);
      return;
    }
    let attempts = 0;
    const focusTarget = () => {
      const row = Array.from(tableRef.current?.querySelectorAll('tr[data-posting-key]') || [])
        .find(element => element.dataset.postingKey === pendingFocus.key);
      const controls = Array.from(row?.querySelectorAll('button:not([disabled]), select:not([disabled])') || []);
      const target = controls[pendingFocus.backwards ? controls.length - 1 : 0];
      if (target) {
        target.focus({ preventScroll: true });
        setPendingFocus(null);
      } else if (++attempts < 12) {
        focusFrameRef.current = requestAnimationFrame(focusTarget);
      } else {
        setPendingFocus(null);
      }
    };
    focusFrameRef.current = requestAnimationFrame(focusTarget);
    return () => cancelAnimationFrame(focusFrameRef.current);
  }, [pendingFocus, filteredPostings, getPostingKey]);

  const renderRowSpacer = (key, height) => height > 0 ? (
    <tr key={key} aria-hidden="true" role="presentation" style={{ border: 0 }}>
      <td colSpan={8} style={{ height, padding: 0, border: 0, fontSize: 0, lineHeight: 0 }} />
    </tr>
  ) : null;

  

  const getTotalCVsFromPortalData = (portalData) => {
  if (!portalData) return 0;
  let total = 0;
  // Loop through dates and portals to sum totalCv
  Object.values(portalData).forEach(dateData => {
    Object.values(dateData).forEach(portalInfo => {
      total += (portalInfo.totalCv || 0);
    });
  });
  return total;
};

  return (
    <div className="min-h-screen bg-gray-50 font-['Calibri'] p-2 print:p-0 print:bg-white"
        onPointerDownCapture={() => setPendingFocus(null)}>
      
      {/* 1. HEADER & INTERACTIVE FILTERS */}
<div ref={pageHeaderRef} className="flex flex-col gap-4 mb-3 print:hidden">
  
  {/* Top Heading & Simple Stats Card */}
  <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
    <div>
      <h1 className="text-2xl font-black text-[#103c7f] uppercase tracking-tight flex items-center gap-2">
        <ExternalLink size={24}/> Job Posting Panel
      </h1>
      <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mt-1">Manage & Track Published Links</p>
    </div>
    
    {/* Simple Stats Card */}
    <div aria-busy={loading} className="flex gap-4 bg-white p-3 rounded-xl border border-gray-200 shadow-sm flex-wrap">
      {/* TOTAL POSTS */}
      <div className="text-center px-4 border-r border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 uppercase">Total Posts</p>
        <p className="text-xl font-black text-slate-800">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.length : 0}
          </PostingStatValue>
        </p>
      </div>

      {/* PENDING */}
      <div className="text-center px-4 border-r border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 uppercase">Pending</p>
        <p className="text-xl font-black text-orange-500">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.filter(p => p.status === 'Pending').length : 0}
          </PostingStatValue>
        </p>
      </div>

      {/* OPEN */}
      <div className="text-center px-4 border-r border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 uppercase">Open</p>
        <p className="text-xl font-black text-green-600">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.filter(p => p.status === 'Open' || p.jdStatus === 'Live').length : 0}
          </PostingStatValue>
        </p>
      </div>

      {/* PAUSED */}
      <div className="text-center px-4 border-r border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 uppercase">Paused</p>
        <p className="text-xl font-black text-gray-500">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.filter(p => p.status === 'Paused').length : 0}
          </PostingStatValue>
        </p>
      </div>

      {/* FLAGGED */}
      <div className="text-center px-4 border-r border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 uppercase">Flagged</p>
        <p className="text-xl font-black text-yellow-600">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.filter(p => p.status === 'Flagged').length : 0}
          </PostingStatValue>
        </p>
      </div>

      {/* CLOSED */}
      <div className="text-center px-4 border-r border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 uppercase">Closed</p>
        <p className="text-xl font-black text-red-500">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.filter(p => p.status === 'Closed' || p.jdStatus === 'Deleted').length : 0}
          </PostingStatValue>
        </p>
      </div>

      {/* TOTAL CVs */}
      <div className="text-center px-4 border-r border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 uppercase">CVs</p>
        <p className="text-xl font-black text-indigo-600">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.reduce((sum, p) => sum + (p.portalDateWiseCounts ? Object.values(p.portalDateWiseCounts).reduce((s, dateData) => s + Object.values(dateData).reduce((subSum, portalData) => subSum + portalData.totalCv, 0), 0) : 0), 0) : 0}
          </PostingStatValue>
        </p>
      </div>

      {/* TOTAL CALLS */}
      <div className="text-center px-4">
        <p className="text-[10px] font-bold text-gray-400 uppercase">Calls</p>
        <p className="text-xl font-black text-emerald-600">
          <PostingStatValue loading={loading}>
          {Array.isArray(postings) ? postings.reduce((sum, p) => sum + (p.portalDateWiseCounts ? Object.values(p.portalDateWiseCounts).reduce((s, dateData) => s + Object.values(dateData).reduce((subSum, portalData) => subSum + portalData.totalCall, 0), 0) : 0), 0) : 0}
          </PostingStatValue>
        </p>
      </div>
    </div>
  </div>

  {/* NEW: DUAL FILTER CONTROLLER ENGINE */}
 <div className="w-full bg-white p-3 rounded-xl border border-gray-200 shadow-sm flex flex-col sm:flex-row gap-4 items-end">
  
  {/* 1. Client & Profile Omni Search Bar */}
  <div className="flex-1 w-full">
    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1 ml-0.5">Search Matrix</label>
    <div className="relative group">
      <input 
        type="text" 
        placeholder="Search Client or Profile Name..." 
        value={searchTerm} 
        onChange={(e) => setSearchTerm(e.target.value)}
        className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-gray-200 rounded-lg text-xs font-bold text-slate-700 outline-none focus:border-blue-500 focus:bg-white transition-all shadow-inner"
      />
      <Search size={14} className="absolute left-3 top-2.5 text-gray-400 group-focus-within:text-blue-500 transition-colors" />
    </div>
  </div>

  {/* 2. Date Range Filter (From -> To received date mapping) */}
  <div className="flex flex-row gap-2 items-center w-full sm:w-auto">
    <div className="w-full sm:w-36">
      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1 ml-0.5">Received From</label>
      <input 
        type="date" 
        value={dateFrom} 
        onChange={(e) => setDateFrom(e.target.value)}
        className="w-full bg-slate-50 border border-gray-200 text-slate-700 py-1 px-2.5 rounded-lg text-xs font-bold shadow-inner focus:outline-none focus:border-blue-500 focus:bg-white transition-all cursor-pointer"
      />
    </div>
    <div className="w-full sm:w-36">
      <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest block mb-1 ml-0.5">Received To</label>
      <input 
        type="date" 
        value={dateTo} 
        onChange={(e) => setDateTo(e.target.value)}
        className="w-full bg-slate-50 border border-gray-200 text-slate-700 py-1 px-2.5 rounded-lg text-xs font-bold shadow-inner focus:outline-none focus:border-blue-500 focus:bg-white transition-all cursor-pointer"
      />
    </div>
  </div>

  {/* NEW: DYNAMIC CLEAR FILTERS BUTTON */}
  {(searchTerm || dateFrom || dateTo) && (
    <button
      onClick={() => {
        setSearchTerm("");
        setDateFrom("");
        setDateTo("");
      }}
      className="w-full sm:w-auto px-4 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 rounded-lg text-xs font-black uppercase tracking-wider transition-all cursor-pointer shadow-sm hover:shadow active:scale-95 h-[30px] flex items-center justify-center whitespace-nowrap"
    >
      Clear Filters
    </button>
  )}

</div>
</div>

        {/* 2. TABLE */}
        {loading ? (
          <PostingLoadingTable />
        ) : error ? (
          <div className="bg-red-50 border border-red-200 rounded-2xl shadow-sm print:hidden flex items-center justify-center py-20">
            <div className="text-center">
              <div className="text-red-500 mb-2">⚠️</div>
              <p className="text-red-700 font-bold">Error loading postings</p>
              <p className="text-red-600 text-sm mt-1">{error}</p>
              <button
                onClick={fetchJDs}
                className="mt-4 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-bold transition"
              >
                Retry
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-sm print:hidden">
            <div ref={horizontalScrollRef} className="overflow-x-auto">
                <table ref={tableRef} className="w-full text-left border-collapse min-w-[1000px]"
                    aria-rowcount={filteredPostings.length + 1}
                    style={columnLayout ? { tableLayout: 'fixed', minWidth: columnLayout.minWidth } : undefined}>
                    {columnLayout && <colgroup>{columnLayout.widths.map((width, index) => (
                      <col key={index} style={{ width: width + '%' }} />
                    ))}</colgroup>}
                   <PostingTableHead headRef={tableHeadRef} />
                   <tbody className="text-xs text-gray-700 font-medium divide-y divide-gray-100"
                       onFocusCapture={event => {
                         const row = event.target.closest('tr[data-posting-key]');
                         if (row) setFocusedPostingKey(row.dataset.postingKey);
                       }}
                       onBlurCapture={event => {
                         if (!event.currentTarget.contains(event.relatedTarget)) {
                           setFocusedPostingKey(null);
                           setPendingFocus(null);
                         }
                       }}
                       onKeyDownCapture={handleVirtualTab}>
                       {Array.isArray(filteredPostings) && filteredPostings.length > 0 ? <>
                       {virtualRows.flatMap((virtualRow, virtualIndex) => {
                         const post = filteredPostings[virtualRow.index];
                         const previousEnd = virtualIndex === 0 ? tableGeometry.scrollMargin : virtualRows[virtualIndex - 1].end;
                         

                         return [renderRowSpacer('gap-' + virtualRow.key, virtualRow.start - previousEnd), (
                         <tr key={virtualRow.key} ref={rowVirtualizer.measureElement}
                             data-index={virtualRow.index} data-posting-key={virtualRow.key}
                             aria-rowindex={virtualRow.index + 2} className="hover:bg-blue-50/30 transition group">

                             <td className="p-2 border-r border-gray-100 whitespace-nowrap">
                                 <span className="flex items-center gap-1.5 text-gray-600 font-bold bg-gray-50 px-2 py-1 rounded border border-gray-200">
                                     <Calendar size={12} className="text-[#103c7f]"/> {post.date}
                                 </span>
                             </td>

                             <td className="p-2 border-r border-gray-100">
                                 <div className="flex flex-col items-start gap-1">
                                     <span className={`text-[9px] px-2 py-0.5 rounded font-black uppercase tracking-widest ${
                                         post.job_type === 'Domestic' ? 'bg-blue-50 text-blue-700 border border-blue-100' : 'bg-purple-50 text-purple-700 border border-purple-100'
                                     }`}>
                                         {post.job_type}
                                     </span>
                                     <span className="flex items-center gap-1 font-bold text-gray-800">
                                         <User size={12} className="text-gray-400"/> {post.created_by_name || 'CRM'}
                                     </span>
                                 </div>
                             </td>

                             <td className="p-2 border-r border-gray-100 font-bold text-gray-800">
                                 <div className="flex items-center gap-1.5"><Building2 size={14} className="text-gray-400"/> {post.client_name}</div>
                             </td>

                             <td className="p-2 border-r border-gray-100">
                                 <span className="font-black text-[#103c7f] text-sm">{post.job_title}</span>

                             </td>

                             <td className="p-2 border-r border-gray-100 text-center align-middle">
                                 <button
                                     onClick={() => handleViewJD(post)}
                                     className="inline-flex items-center gap-1 bg-gray-50 hover:bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg border border-gray-200 font-bold transition shadow-sm"
                                 >
                                     <FileText size={14}/> View
                                 </button>
                             </td>

                             {/* Dynamic Status Column */}
 <td className="p-2 border-r border-gray-100 text-center">
   <select
     value={
       post.status === 'Sent' ? 'Pending' :
       post.status === 'Live' ? 'Open' :
       post.status === 'Deleted' ? 'Closed' :
       post.status || 'Pending'
     }
     onChange={(e) => handleStatusChange(post.id, e.target.value, post.job_type)}
     className={`text-[9px] font-black uppercase border rounded px-2 py-1 cursor-pointer ${
       (post.status === 'Sent' || (post.status || 'Pending') === 'Pending') ? 'bg-orange-50 text-orange-600 border-orange-200' :
       post.status === 'Open' || post.status === 'Live' ? 'bg-green-50 text-green-700 border-green-200' :
       post.status === 'Paused' ? 'bg-gray-100 text-gray-500 border-gray-200' :
       post.status === 'Closed' || post.status === 'Deleted' ? 'bg-red-50 text-red-600 border-red-200' :
       post.status === 'Flagged' ? 'bg-yellow-50 text-yellow-700 border-yellow-200' :
       'bg-gray-100 text-gray-600 border-gray-200'
     }`}
   >
     <option value="Pending">Pending</option>
     <option value="Open">Open</option>
     <option value="Closed">Closed</option>
     <option value="Paused">Paused</option>
     <option value="Flagged">Flagged</option>
   </select>
 </td>

                             {/* Manage Links Action */}
                             <td className="p-2 border-r border-gray-100 text-center align-middle">
                                 <button
                                     onClick={() => handleOpenManage(post)}
                                     className="inline-flex items-center gap-1.5 bg-[#103c7f] hover:bg-blue-900 text-white px-4 py-2 rounded-lg font-bold transition shadow-sm text-xs uppercase tracking-wide"
                                 >
                                     <Globe size={14}/> Manage Postings
                                 </button>
                             </td>

                             {/* NEW COLUMN: Data Received (CVs) */}
                      <td className="p-2 text-center align-middle">
  <button
    onClick={() => handleOpenDataLog(post)}
    className="group relative flex flex-col items-center justify-center p-2 rounded-xl bg-gradient-to-br from-indigo-50 to-white hover:from-indigo-100 hover:to-indigo-50 text-indigo-700 transition-all duration-200 border border-indigo-100 hover:border-indigo-200 shadow-sm hover:shadow-md min-w-[90px]"
    title="Click to Log CVs & Calls"
  >
    {/* Stats Container */}
    <div className="flex items-center justify-center gap-3 w-full">
      {/* CV Section */}
      <div className="flex flex-col items-center">
        <div className="flex items-center gap-1 text-indigo-600">
          <Database size={12} className="opacity-70" />
          <span className="text-xl font-black">{post.uniqueCandidatesCount || 0}</span>
        </div>
        <span className="text-[8px] font-bold uppercase tracking-wider text-indigo-500/70">CVs</span>
      </div>
      
      {/* Divider */}
      <div className="w-px h-8 bg-indigo-200"></div>
      
      {/* Calls Section */}
      <div className="flex flex-col items-center">
        <div className="flex items-center gap-1 text-emerald-600">
          <Phone size={12} className="opacity-70" />
          <span className="text-xl font-black">{post.totalConversationsCount || 0}</span>
        </div>
        <span className="text-[8px] font-bold uppercase tracking-wider text-emerald-500/70">Calls</span>
      </div>
    </div>
    
    {/* Bottom Label */}
    <div className="mt-1.5 pt-1 border-t border-indigo-100 w-full text-center">
      <span className="text-[7px] font-black uppercase tracking-wider text-indigo-400 group-hover:text-indigo-600 transition">
        📊 Log Analytics
      </span>
    </div>
  </button>
</td>

</tr>
                          )];
                        })}
                        {renderRowSpacer('bottom', virtualRows.length
                          ? totalRowHeight - (virtualRows[virtualRows.length - 1].end - tableGeometry.scrollMargin)
                          : totalRowHeight)}
                        </> : (
                          <tr>
                            <td colSpan="8" className="p-12 text-center text-gray-400 font-bold uppercase tracking-widest">
                              {postings.length > 0 ? 'No postings match your filters' : 'No postings found'}
                            </td>
                          </tr>
                        )}
                 </tbody>
              </table>
          </div>
       </div>
        )}

      {/* --- 3. CV DATA LOGGING MODAL --- */}
      {isDataModalOpen && selectedJD && (
          <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm flex justify-center items-center z-[100] p-4 print:hidden">
              <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 border-4 border-white">
                  
                  <div className="bg-indigo-600 px-6 py-4 flex justify-between items-start text-white shrink-0">
                        <div>
                            <h2 className="text-lg font-black uppercase tracking-wide flex items-center gap-2">
                                <Database size={20}/> Track Data / CVs Received
                            </h2>
                            <p className="text-xs text-indigo-200 font-bold mt-1">
                                {selectedJD.job_title} <span className="text-indigo-400 mx-1">•</span> Total Logged: {getTotalCVsFromPortalData(selectedJD.portalDateWiseCounts)} CVs
                            </p>
                        </div>
                        <button onClick={() => setIsDataModalOpen(false)} className="hover:bg-white/20 p-1.5 rounded transition bg-white/10">
                            <X size={20} />
                        </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 bg-gray-50 custom-scrollbar flex flex-col gap-6">
                        
                   

                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex-1 flex flex-col">
                            <h4 className="text-xs font-black text-gray-400 uppercase tracking-widest m-5 mb-0 pb-2 border-b flex items-center gap-2"><BarChart2 size={16}/> Data History</h4>
                            <div className="p-5 overflow-y-auto">
                                {!selectedJD.portalDateWiseCounts || Object.keys(selectedJD.portalDateWiseCounts).length === 0 ? (
                                    <div className="text-center py-10 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
                                        <Database size={32} className="mx-auto mb-2 opacity-50"/>
                                        <p className="font-bold text-sm">No data logged yet.</p>
                                    </div>
                                ) : (
                                    <table className="w-full text-left text-sm">
                                        <thead className="text-[10px] uppercase text-gray-400 bg-gray-50 border-b border-gray-200">
                                            <tr>
                                                <th className="p-3">Date</th>
                                                <th className="p-3">Platform / Source</th>
                                                <th className="p-3 text-center">CVs Received</th>
                                                <th className="p-3 text-center">Calling Done</th> 
                                               
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100 font-medium">
                                            {Object.entries(selectedJD.portalDateWiseCounts).flatMap(([date, portals]) =>
                                                Object.entries(portals).map(([portal, counts]) => (
                                                    <tr key={`${date}-${portal}`} className="hover:bg-gray-50">
                                                        <td className="p-3 text-gray-600 font-mono text-xs">{date}</td>
                                                        <td className="p-3 font-bold text-gray-800">{portal}</td>
                                                        <td className="p-3 text-center font-black text-indigo-600 bg-indigo-50/50">{counts.totalCv || 0}</td>
                                                        <td className="p-3 text-center font-black text-green-700 bg-green-50/50">{counts.totalCall || 0}</td>
                                                       
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                  </div>
              </div>
          </div>
      )}

      {/* --- 4. MANAGE POSTINGS MODAL --- */}
      {isManageModalOpen && selectedJD && (
          <div className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm flex justify-center items-center z-[100] p-4 print:hidden">
              <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 border-4 border-white">
                  
                  <div className="bg-[#103c7f] px-6 py-4 flex justify-between items-start text-white shrink-0">
                        <div>
                            <h2 className="text-lg font-black uppercase tracking-wide flex items-center gap-2">
                                <Globe size={20}/> Publish Tracking
                            </h2>
                            <p className="text-xs text-blue-200 font-bold mt-1">
                                {selectedJD.job_title} <span className="text-blue-400 mx-1">•</span> {selectedJD.client_name}
                            </p>
                        </div>
                        <button onClick={() => setIsManageModalOpen(false)} className="hover:bg-white/20 p-1.5 rounded transition bg-white/10">
                            <X size={20} />
                        </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 bg-gray-50 custom-scrollbar flex flex-col gap-6">
                        
                        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
                            <h4 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-3 border-b pb-2 flex items-center gap-1"><PlusCircle size={14}/> Add New Platform Link</h4>
                            <div className="flex flex-col md:flex-row gap-3 items-end">
                                <div className="w-full md:w-1/4">
                                    <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Posted On</label>
                                    <input type="date" className="w-full border border-gray-300 rounded-lg p-2 text-sm font-bold outline-none focus:border-[#103c7f]" value={newLink.postedOn} onChange={(e) => setNewLink({...newLink, postedOn: e.target.value})}/>
                                </div>
                                <div className="w-full md:w-1/4">
                                    <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Platform</label>
                                    <select className="w-full border border-gray-300 rounded-lg p-2 text-sm font-bold outline-none focus:border-[#103c7f]" value={newLink.platform} onChange={(e) => setNewLink({...newLink, platform: e.target.value})}>
                                        {platformOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                    </select>
                                </div>
                                <div className="w-full md:w-2/4">
                                    <label className="text-[10px] font-bold text-gray-500 uppercase block mb-1">Live URL (Proof Link)</label>
                                    <div className="relative">
                                        <LinkIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
                                        <input type="url" placeholder="https://..." className="w-full border border-gray-300 rounded-lg p-2 pl-8 text-sm font-medium outline-none focus:border-[#103c7f]" value={newLink.live_url} onChange={(e) => setNewLink({...newLink, live_url: e.target.value})}/>
                                    </div>
                                 </div>
                                 <button
                                     onClick={handleAddLink}
                                     disabled={isSavingLink}
                                     className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm px-5 py-2 rounded-lg transition shadow-md w-full md:w-auto shrink-0 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                 >
                                     {isSavingLink ? (
                                         <>
                                             <Loader2 size={16} className="animate-spin" />
                                             Saving...
                                         </>
                                     ) : (
                                         'Save Link'
                                     )}
                                 </button>
                            </div>
                        </div>

                        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden flex-1 flex flex-col">
                            <h4 className="text-xs font-black text-gray-400 uppercase tracking-widest m-5 mb-0 pb-2 border-b">Currently Posted On ({(selectedJD.publishingDetails || []).length})</h4>
                            <div className="p-5 overflow-y-auto">
                                {(selectedJD.publishingDetails || []).length === 0 ? (
                                    <div className="text-center py-10 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl">
                                        <Globe size={32} className="mx-auto mb-2 opacity-50"/>
                                        <p className="font-bold text-sm">No links added yet.</p>
                                    </div>
                                ) : (
                                    <table className="w-full text-left text-sm">
                                        <thead className="text-[10px] uppercase text-gray-400 bg-gray-50 border-b border-gray-200">
                                            <tr>
                                                <th className="p-3">Platform</th>
                                                <th className="p-3">Posted On</th>
                                                <th className="p-3">Proof Link</th>
                                                <th className="p-3 text-center">Stage Toggle</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {selectedJD.publishingDetails.map(pub => (
                                                <tr key={pub.id} className="hover:bg-gray-50">
                                                    <td className="p-3 font-bold text-gray-800">{pub.platform}</td>
                                                    <td className="p-3 text-gray-600 text-xs">{pub.postedOn || '-'}</td>
                                                    <td className="p-3">{pub.live_url ? (
                                                        <a href={pub.live_url} target="_blank" rel="noreferrer" className="text-blue-500 hover:text-blue-700 hover:underline flex items-center gap-1 w-fit">
                                                            <LinkIcon size={12}/> View Link
                                                        </a>
                                                    ) : '-'}</td>
                                                    <td className="p-3 text-center">
                                                        <button onClick={() => handleToggleStage(pub.id, pub.stage)} className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-black uppercase transition border ${pub.stage === 'Active' ? 'bg-green-100 text-green-700 border-green-200 hover:bg-red-50 hover:text-red-600' : 'bg-gray-100 text-gray-500 border-gray-200 hover:bg-green-50 hover:text-green-700'}`}>
                                                            {pub.stage === 'Active' ? <PlayCircle size={14}/> : <PauseCircle size={14}/>} {pub.stage}
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>

                  </div>
              </div>
          </div>
      )}

      {/* --- 5. PDF PREVIEW MODAL (Unchanged) --- */}
      {isPreviewOpen && selectedJD && (
        <div className="fixed inset-0 bg-gray-900/95 backdrop-blur-xl flex justify-center items-center z-[9999] p-0 md:p-4 print:static print:block print:bg-white print:p-0 print:z-auto" style={{ zIndex: 99999 }}>
            <div className="bg-transparent w-full max-w-[800px] h-full md:h-[95vh] flex flex-col overflow-hidden animate-in zoom-in-95 relative shadow-2xl rounded-2xl print:block print:h-auto print:max-w-full print:shadow-none print:rounded-none">
                
                <div className="bg-[#103c7f] text-white p-4 flex justify-between items-center shrink-0 border-b border-blue-900 print:hidden">
                    <div className="flex items-center gap-3">
                        <FileText size={20} />
                        <div>
                            <h3 className="font-bold text-lg uppercase tracking-wide">Document Preview</h3>
                             <p className="text-[10px] text-blue-200 font-bold tracking-widest uppercase">For Client: {selectedJD.req_data?.client_name || selectedJD.client_name}</p>
                        </div>
                    </div>
                    <div className="flex gap-3">
                        <button onClick={downloadPDF} className="flex items-center gap-2 bg-green-500 hover:bg-green-600 text-white px-4 py-2 rounded-lg text-xs font-bold transition shadow-lg uppercase tracking-wider hidden">
                            <Download size={16}/> Save as PDF
                        </button>
                        <button onClick={() => setIsPreviewOpen(false)} className="hover:bg-white/20 p-2 rounded-full transition"><X size={20}/></button>
                    </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto bg-gray-200 p-4 md:p-8 block print:bg-white print:p-0">
                    <div className="bg-white w-full max-w-[210mm] min-h-[297mm] h-max mx-auto p-[10mm] md:p-[15mm] shadow-xl text-black font-['Calibri'] relative print:shadow-none print:m-0" id="pdf-content">
                        
                        <div className="mb-10"><Image src="/maven-logo.png" alt="Maven Jobs" width={220} height={70} className="object-contain" priority /></div>

                        <div className="border border-black p-8 min-h-[850px] relative print:border-none print:p-0">
                            
                             <div className="space-y-4 mb-10 text-[15px] leading-relaxed">
                                 {(selectedJD.req_data?.job_title || selectedJD.job_title) && <p><span className="font-bold">JOB TITLE : </span> {selectedJD.req_data?.job_title || selectedJD.job_title}</p>}
                                 {(selectedJD.req_data?.location || selectedJD.location) && <p><span className="font-bold">LOCATION : </span> {selectedJD.req_data?.location || selectedJD.location}</p>}
                                 {selectedJD.req_data?.experience && <p><span className="font-bold">EXPERIENCE : </span> {selectedJD.req_data.experience}</p>}
                                 {selectedJD.req_data?.employment_type && <p><span className="font-bold">EMPLOYMENT TYPE : </span> {selectedJD.req_data.employment_type}</p>}
                                 {selectedJD.req_data?.working_days && <p><span className="font-bold">WORKING DAYS : </span> {selectedJD.req_data.working_days}</p>}
                                 {selectedJD.req_data?.timings && <p><span className="font-bold">TIMINGS : </span> {selectedJD.req_data.timings}</p>}
                                 {(selectedJD.req_data?.package || selectedJD.package) && <p><span className="font-bold">PACKAGE : </span> {selectedJD.req_data?.package || selectedJD.package}</p>}
                                 {selectedJD.req_data?.tool_req && <p><span className="font-bold">TOOL REQUIREMENT : </span> {selectedJD.req_data.tool_req}</p>}
                             </div>

                             <div className="space-y-8 text-[15px]">
                                 {selectedJD.req_data?.job_summary && <div><h4 className="font-bold mb-2 uppercase text-[16px]">Job Summary :</h4><p className="leading-relaxed text-justify text-gray-800">{selectedJD.req_data.job_summary}</p></div>}
                                 {selectedJD.req_data?.rnr && <div><h4 className="font-bold mb-2 uppercase text-[16px]">Role & Responsibilities :</h4><ul className="list-disc pl-5 space-y-1.5 text-gray-800">{selectedJD.req_data.rnr?.split('\n').map((line, i) => line.trim() && <li key={i}>{line}</li>)}</ul></div>}
                                 {selectedJD.req_data?.req_skills && <div><h4 className="font-bold mb-2 uppercase text-[16px]">Required Skills :</h4><ul className="list-disc pl-5 space-y-1.5 text-gray-800">{selectedJD.req_data.req_skills?.split('\n').map((line, i) => line.trim() && <li key={i}>{line}</li>)}</ul></div>}
                                 {selectedJD.req_data?.preferred_qual && <div><h4 className="font-bold mb-2 uppercase text-[16px]">Preferred Qualifications :</h4><ul className="list-disc pl-5 space-y-1.5 text-gray-800">{selectedJD.req_data.preferred_qual?.split('\n').map((line, i) => line.trim() && <li key={i}>{line}</li>)}</ul></div>}
                                 {selectedJD.req_data?.company_offers && <div><h4 className="font-bold mb-2 uppercase text-[16px]">What Company Offer :</h4><ul className="list-disc pl-5 space-y-1.5 text-gray-800">{selectedJD.req_data.company_offers?.split('\n').map((line, i) => line.trim() && <li key={i}>{line}</li>)}</ul></div>}
                                 {selectedJD.req_data?.contact_details && <div className="mt-12 pt-6 border-t border-black/20"><h4 className="font-bold mb-3 uppercase text-[16px]">Contact Us To Apply :</h4><div className="whitespace-pre-line leading-loose text-gray-900 font-medium">{selectedJD.req_data.contact_details}</div></div>}
                             </div>

                        </div>
                    </div>
                </div>

            </div>
        </div>
      )}

      {/* --- PRINT MARGIN FIX --- */}
      <style jsx global>{`
        @media print {
            @page { margin: 10mm; }
            body { background-color: white !important; }
        }
      `}</style>

    </div>
  );
}
