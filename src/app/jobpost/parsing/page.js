"use client";
import { useState, useRef, useEffect, useMemo, useCallback, useLayoutEffect } from "react";
import { useVirtualizer, defaultRangeExtractor } from "@tanstack/react-virtual";
import { useQuery } from "@tanstack/react-query";
import { cvParsingKey, useJobpostCache } from "../cv-parsing-cache";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import jsPDF from "jspdf";
import {
    UploadCloud, FileText, Search, Calendar, MapPin,
    Loader2, History, File, CheckCircle2, X, AlertCircle, User, MessageSquare
} from "lucide-react";
import * as API from '@/lib/api-client';

const EMPTY_CANDIDATES = [];

// CV Preview Component - Handles PDF, Images, and Word documents
function CVPreview({ url, name }) {
    const [blobUrl, setBlobUrl] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [fileType, setFileType] = useState(null);

    useEffect(() => {
        const fetchFileAsBlob = async () => {
            try {
                setLoading(true);
                setError(null);

                const response = await fetch(url);

                if (!response.ok) {
                    throw new Error(`Failed to fetch file: ${response.status}`);
                }

                const blob = await response.blob();

                // Detect actual file type from magic bytes if binary/octet-stream
                let detectedType = blob.type;
                if (blob.type === 'binary/octet-stream' || blob.type === 'application/octet-stream') {
                    const arrayBuffer = await blob.arrayBuffer();
                    const bytes = new Uint8Array(arrayBuffer.slice(0, 8));
                    const header = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');

                    // PDF: starts with 25 50 44 46 (%PDF)
                    if (header.startsWith('25504446')) {
                        detectedType = 'application/pdf';
                    }
                    // PNG: 89 50 4E 47
                    else if (header.startsWith('89504e47')) {
                        detectedType = 'image/png';
                    }
                    // JPG: FF D8 FF
                    else if (header.startsWith('ffd8ff')) {
                        detectedType = 'image/jpeg';
                    }
                    // DOCX (ZIP): 50 4B (PK)
                    else if (header.startsWith('504b')) {
                        detectedType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
                    }
                }
                setFileType(detectedType);

                // For images, convert to PDF first
                if (detectedType.startsWith('image/')) {
                    const img = new Image();
                    const imgUrl = URL.createObjectURL(blob);

                    await new Promise((resolve, reject) => {
                        img.onload = resolve;
                        img.onerror = reject;
                        img.src = imgUrl;
                    });

                    // Convert image to PDF
                    const orientation = img.width > img.height ? 'landscape' : 'portrait';
                    const pdf = new jsPDF({
                        orientation: orientation,
                        unit: 'px',
                        format: [img.width, img.height]
                    });

                    pdf.addImage(imgUrl, 'JPEG', 0, 0, img.width, img.height);
                    const pdfBlob = pdf.output('blob');
                    const pdfUrl = URL.createObjectURL(pdfBlob);
                    setBlobUrl(pdfUrl);
                } else if (detectedType === 'application/pdf') {
                    // For PDFs with wrong content-type, create blob with correct type
                    const pdfBlob = new Blob([blob], { type: 'application/pdf' });
                    const fileBlobUrl = URL.createObjectURL(pdfBlob);
                    setBlobUrl(fileBlobUrl);
                } else {
                    // For other files, create blob URL
                    const fileBlobUrl = URL.createObjectURL(blob);
                    setBlobUrl(fileBlobUrl);
                }

                setLoading(false);
            } catch (err) {
                console.error('Error fetching file:', err);
                setError(err.message);
                setLoading(false);
            }
        };

        if (url) {
            fetchFileAsBlob();
        }

        return () => {
            if (blobUrl) {
                URL.revokeObjectURL(blobUrl);
            }
        };
    }, [url]);

    if (loading) {
        return (
            <div className="flex items-center justify-center w-full h-full">
                <Loader2 size={32} className="animate-spin text-blue-500" />
                <span className="ml-3 text-sm font-bold text-slate-500">Loading...</span>
            </div>
        );
    }

    if (error) {
        return (
            <div className="text-center text-slate-500 p-4">
                <File size={48} className="mx-auto mb-4 opacity-50" />
                <p className="text-lg font-black uppercase tracking-widest mb-1">Error Loading File</p>
                <p className="text-xs font-bold">{error}</p>
                <button
                    onClick={() => window.open(url, '_blank')}
                    className="mt-4 px-4 py-2 bg-blue-500 text-white rounded-lg text-xs font-bold hover:bg-blue-600"
                >
                    Open in New Tab
                </button>
            </div>
        );
    }

    const isPDF = fileType === 'application/pdf';
    const isImage = fileType && fileType.startsWith('image/');
    const isWord = fileType === 'application/msword' ||
        fileType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    if (isImage) {
        // Image converted to PDF - display in iframe (native PDF viewer controls)
        return (
            <iframe
                src={blobUrl}
                className="w-full h-full border-0 rounded-lg"
                title={`CV Image: ${name}`}
            />
        );
    }

    if (isWord) {
        const googleDocsUrl = `https://docs.google.com/gview?url=${encodeURIComponent(url)}&embedded=true`;
        return (
            <iframe
                src={googleDocsUrl}
                className="w-full h-full border-0 rounded-lg"
                title={`Word Document Preview: ${name}`}
                onError={() => setError('Failed to load preview. The file may not be publicly accessible.')}
            />
        );
    }

    return (
        <iframe
            src={blobUrl}
            className="w-full h-full border-0 rounded-lg"
            title={`CV Preview: ${name}`}
        />
    );
}

export default function CVParsingPage() {
    const router = useRouter(); // Initialize router
    const fileInputRef = useRef(null);
    const tableScrollRef = useRef(null);
    const tableHeadRef = useRef(null);
    const [tableHeaderHeight, setTableHeaderHeight] = useState(0);
    const [columnWidths, setColumnWidths] = useState(null);
    const [tableMinWidth, setTableMinWidth] = useState(1300);
    const [focusedCandidateId, setFocusedCandidateId] = useState(null);

    // --- STATE ---
    const [isParsing, setIsParsing] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [selectedFile, setSelectedFile] = useState(null);
    const [selectedPortal, setSelectedPortal] = useState("");


    // Sirf CV view karne ke liye ek modal state rakha hai
    const [cvModalOpen, setCvModalOpen] = useState(false);
    const [selectedCandidateCV, setSelectedCandidateCV] = useState(null);

    // Success modal state
    const [successModalOpen, setSuccessModalOpen] = useState(false);
    const [parsedCandidateName, setParsedCandidateName] = useState("");
    const [parsedDataForModal, setParsedDataForModal] = useState(null);
    const [editableData, setEditableData] = useState(null);

    // Duplicate candidate modal state
    const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
    const [duplicateData, setDuplicateData] = useState(null);
    const [newConversation, setNewConversation] = useState("");
    const [isAddingConversation, setIsAddingConversation] = useState(false);
    const [isAddingToParsing, setIsAddingToParsing] = useState(false);

    // --- PARSED DATA ---
    const { currentUserId, readResponse, invalidateCandidates, isCurrentAccount,
        saveParsingScroll, readParsingScroll, clearParsingScroll } = useJobpostCache();
    const scrollRestoration = useRef(readParsingScroll());
    useLayoutEffect(() => { clearParsingScroll(); }, [clearParsingScroll]);
    const candidatesQuery = useQuery({
        queryKey: cvParsingKey(currentUserId),
        enabled: Boolean(currentUserId),
        queryFn: async ({ signal }) => {
            if (!isCurrentAccount(currentUserId) || signal.aborted) throw new DOMException('Account changed.', 'AbortError');
            const response = await API.apiGet('/api/jobpost/parsing', { signal });
            const result = await readResponse(response);
            if (!response.ok || result?.success !== true || !Array.isArray(result.data) ||
                !result.data.every(item => item && typeof item === 'object' && typeof item.id === 'string')) {
                throw new Error('Unable to load CV parsing data. Please retry.');
            }
            if (signal.aborted || !isCurrentAccount(currentUserId)) {
                throw new DOMException('Account changed.', 'AbortError');
            }
            return result.data.map(item => ({
                id: item.id,
                portal: item.portal || "NA",
                portal_date: item.portal_date || null,
                portalDate: item.portal_date ? new Date(item.portal_date).toLocaleDateString("en-GB", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric"
                }) : "NA",
                name: item.name || "NA",
                email: item.email || "NA",
                mobile: item.mobile || "NA",
                location: item.location || "NA",
                gender: item.gender || "NA",
                qualification: item.qualification || "NA",
                experience: item.experience !== null && item.experience !== undefined ? `${item.experience} years` : "NA",
                topSkills: item.top_skills || "NA",
                recentCompany: item.recent_company || "NA",
                collegeName: item.college_name || "NA",
                allSkills: item.skills_all || "NA",
                allCompanies: item.company_names_all || "NA",
                status: item.status || "Pending",
                cvUrl: item.cv_url || null,
                is_shared: item.is_shared || false,
                latest_status: item.latest_status || '-',
                latest_user: item.latest_user || '-',
                latest_date: item.latest_date || '-',
                latest_remarks: item.latest_remarks || '-',
                latest_profile: item.latest_profile || '-'
            }));
        },
        staleTime: 30 * 1000,
        gcTime: 5 * 60 * 1000,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: false,
    });
    const parsedData = candidatesQuery.error?.accessFailure
        ? EMPTY_CANDIDATES : candidatesQuery.data ?? EMPTY_CANDIDATES;
    const isLoading = candidatesQuery.data === undefined && candidatesQuery.isPending;
    const initialError = candidatesQuery.data === undefined && candidatesQuery.isError;
    const backgroundError = candidatesQuery.data !== undefined && candidatesQuery.isError;
    const [statusFilter, setStatusFilter] = useState("");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [profileQuery, setProfileQuery] = useState("");

    // Fixed status options
    const statusOptions = [
        "Shortlisted",
        "Conversion",
        "Asset",
        "Not Picked",
        "Not Interested",
        "Interview",
        "Not In Service",
        "Other"
    ];

    // Filter data based on status, date range and search
    const filteredParsedData = useMemo(() => {
        let filtered = parsedData;

        // Search filter
        if (searchQuery) {
            const query = searchQuery.toLowerCase();
            filtered = filtered.filter(row =>
                row.name?.toLowerCase().includes(query) ||
                row.email?.toLowerCase().includes(query) ||
                row.mobile?.includes(query)
            );
        }

        // Profile filter (latest_profile / job_title)
        if (profileQuery) {
            const query = profileQuery.toLowerCase();
            filtered = filtered.filter(row =>
                row.latest_profile?.toLowerCase().includes(query)
            );
        }

        if (statusFilter) {
            filtered = filtered.filter(row => row.latest_status === statusFilter);
        }

        if (fromDate) {
            const from = new Date(fromDate);
            filtered = filtered.filter(row => {
                if (!row.portal_date) return true;
                const rowDate = new Date(row.portal_date);
                return !isNaN(rowDate) && rowDate >= from;
            });
        }

        if (toDate) {
            const to = new Date(toDate);
            filtered = filtered.filter(row => {
                if (!row.portal_date) return true;
                const rowDate = new Date(row.portal_date);
                return !isNaN(rowDate) && rowDate <= to;
            });
        }

        return filtered;
    }, [parsedData, statusFilter, fromDate, toDate, searchQuery, profileQuery]);

    const getCandidateKey = useCallback(
        index => filteredParsedData[index].id,
        [filteredParsedData]
    );
    const focusedIndex = useMemo(
        () => focusedCandidateId === null ? -1 : filteredParsedData.findIndex(row => row.id === focusedCandidateId),
        [filteredParsedData, focusedCandidateId]
    );
    const extractCandidateRange = useCallback(range => {
        const indexes = defaultRangeExtractor(range);
        // Keep keyboard focus mounted, even outside the visible range.
        if (focusedIndex >= 0 && !indexes.includes(focusedIndex)) {
            indexes.push(focusedIndex);
            indexes.sort((a, b) => a - b);
        }
        return indexes;
    }, [focusedIndex]);
    const rowVirtualizer = useVirtualizer({
        count: filteredParsedData.length,
        getScrollElement: () => tableScrollRef.current,
        getItemKey: getCandidateKey,
        estimateSize: () => 80,
        overscan: 8,
        scrollMargin: tableHeaderHeight,
        scrollPaddingStart: tableHeaderHeight,
        rangeExtractor: extractCandidateRange,
    });
    const virtualRows = rowVirtualizer.getVirtualItems();
    const totalRowHeight = rowVirtualizer.getTotalSize();

    useLayoutEffect(() => {
        if (isLoading || !tableHeadRef.current) return;
        const head = tableHeadRef.current;
        const update = () => setTableHeaderHeight(head.getBoundingClientRect().height);
        update();
        const observer = new ResizeObserver(update);
        observer.observe(head);
        return () => observer.disconnect();
    }, [isLoading]);

    useLayoutEffect(() => {
        if (isLoading || columnWidths || virtualRows.length === 0) return;
        // Capture native first-window auto-layout, then retain its proportions
        // as rows recycle. Never infer fixed widths from conflicting CSS hints.
        const cells = Array.from(tableHeadRef.current?.rows[0]?.cells || []);
        const widths = cells.map(cell => cell.getBoundingClientRect().width);
        const total = widths.reduce((sum, width) => sum + width, 0);
        if (widths.length === 12 && total > 0) {
            // Preserve intrinsic horizontal overflow, without freezing a wide viewport.
            setTableMinWidth(total > tableScrollRef.current.clientWidth + 1 ? Math.max(1300, total) : 1300);
            setColumnWidths(widths.map(width => width / total * 100));
        }
    }, [isLoading, columnWidths, virtualRows.length]);

    useLayoutEffect(() => {
        if (isLoading || !tableScrollRef.current) return;
        const scroller = tableScrollRef.current;
        let previousWidth = scroller.clientWidth;
        const observer = new ResizeObserver(() => {
            if (scroller.clientWidth !== previousWidth) {
                previousWidth = scroller.clientWidth;
                rowVirtualizer.measure();
                scroller.querySelectorAll('tr[data-candidate-id]').forEach(row => {
                    rowVirtualizer.measureElement(row);
                });
            }
        });
        observer.observe(scroller);
        return () => observer.disconnect();
    }, [isLoading, rowVirtualizer]);

    const stopScrollRestoration = useCallback(() => {
        if (!scrollRestoration.current) return;
        scrollRestoration.current = null;
        rowVirtualizer.cancelScroll();
    }, [rowVirtualizer]);

    useLayoutEffect(() => {
        const snapshot = scrollRestoration.current;
        const scroller = tableScrollRef.current;
        // Wait for the return-time refresh too, so it cannot undo an old offset.
        if (!snapshot || !scroller || candidatesQuery.data === undefined || candidatesQuery.isFetching) return;
        if (filteredParsedData.length === 0) {
            scrollRestoration.current = null;
            return;
        }
        if (!columnWidths || tableHeaderHeight === 0) return;

        const anchorIndex = filteredParsedData.findIndex(row => row.id === snapshot.anchorId);
        scroller.scrollLeft = Math.min(snapshot.left, Math.max(0, scroller.scrollWidth - scroller.clientWidth));
        if (anchorIndex >= 0) {
            rowVirtualizer.scrollToIndex(anchorIndex, { align: 'start', behavior: 'auto' });
        } else {
            rowVirtualizer.scrollToOffset(snapshot.top, { behavior: 'auto' });
        }

        let frame;
        let attempts = 0;
        let stableFrames = 0;
        const correctAnchor = () => {
            if (scrollRestoration.current !== snapshot) return;
            const anchor = Array.from(scroller.querySelectorAll('tr[data-candidate-id]'))
                .find(row => row.dataset.candidateId === snapshot.anchorId);
            const delta = anchor ? anchor.getBoundingClientRect().top -
                (scroller.getBoundingClientRect().top + scroller.clientTop + tableHeaderHeight) - snapshot.anchorOffset : 0;
            if (anchor && Math.abs(delta) > 1) {
                rowVirtualizer.scrollToOffset(scroller.scrollTop + delta, { behavior: 'auto' });
                stableFrames = 0;
            } else if (anchor || anchorIndex < 0) {
                stableFrames += 1;
            }
            if (++attempts >= 12 || stableFrames >= 3) {
                scrollRestoration.current = null;
                rowVirtualizer.cancelScroll();
                return;
            }
            frame = requestAnimationFrame(correctAnchor);
        };
        frame = requestAnimationFrame(correctAnchor);
        return () => {
            cancelAnimationFrame(frame);
            rowVirtualizer.cancelScroll();
        };
    }, [candidatesQuery.data, candidatesQuery.isFetching, filteredParsedData, columnWidths, tableHeaderHeight, rowVirtualizer]);

    useLayoutEffect(() => {
        const scroller = tableScrollRef.current;
        if (isLoading || !scroller || scrollRestoration.current) return;
        // Clamp invalid vertical positions without resetting horizontal scroll.
        const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        if (scroller.scrollTop > maxTop) scroller.scrollTop = maxTop;
    }, [isLoading, filteredParsedData, totalRowHeight]);

    const renderRowSpacer = (key, height) => height > 0 ? (
        <tr key={key} aria-hidden="true" role="presentation" style={{ border: 0 }}>
            <td colSpan={12} style={{ height, padding: 0, border: 0, fontSize: 0, lineHeight: 0 }} />
        </tr>
    ) : null;

    // --- HANDLERS ---
    const formatFileSize = (bytes) => {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const handleBrowseClick = () => {
        fileInputRef.current?.click();
    };

    const handleFileChange = (e) => {
        const file = e.target.files?.[0];
        if (file) {

            setSelectedFile(file);
        }
    };

    const handleUploadClick = async () => {

        if (!selectedFile) {
            alert("Please select a file first");
            return;
        }

        // Validate file type
        const supportedTypes = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/jpg', 'image/png'];
        const supportedExtensions = ['PDF', 'DOC', 'DOCX', 'JPG', 'JPEG', 'PNG'];

        if (!supportedTypes.includes(selectedFile.type)) {
            alert("File type not supported!\n\nSupported formats:\n• PDF\n• DOC\n• DOCX\n• JPG\n• JPEG\n• PNG");
            return;
        }

        if (!selectedPortal) {
            alert("Please select a portal first");
            return;
        }

        const portal = selectedPortal;

        setIsParsing(true);

        try {
            const formData = new FormData();
            formData.append("file", selectedFile);

            const response = await API.apiUpload("/api/corporate/recruiter/parsing", formData);




            const result = await readResponse(response);


            if (result.success && result.data && result.data.length > 0) {

                const parsed = result.data[0];
                setParsedCandidateName(parsed.Name || "Candidate");
                setParsedDataForModal(parsed);
                const today = new Date().toISOString().split('T')[0];
                setEditableData({
                    portal: portal,
                    portalDate: today,
                    name: parsed.Name || "NA",
                    email: parsed["Email ID"] || "NA",
                    mobile: parsed["Mobile No"] || "NA",
                    location: parsed.Location || "NA",
                    gender: parsed.Gender || "NA",
                    qualification: parsed["Highest Qualification"] || "NA",
                    experience: parsed["Years of Experience"] || "NA",
                    topSkills: parsed["Top Skills"] || "NA",
                    recentCompany: parsed["Recent Company"] || "NA",
                    collegeName: parsed["College Name"] || "NA",
                    allSkills: parsed.Skills || "NA",
                    allCompanies: parsed["Company Names"] || "NA",
                    designation: parsed["Latest Designation"] || "NA"
                });
                setSuccessModalOpen(true);
            } else {
                setParsedCandidateName("");
                setParsedDataForModal(null);
                setEditableData(null);
                setSuccessModalOpen(true);
            }
        } catch (error) {
            console.error("Error parsing CV:", error);

            setParsedCandidateName("");
            setParsedDataForModal(null);
            setEditableData(null);
            setSuccessModalOpen(true);
        } finally {
            setIsParsing(false);

        }
    };

    const handleSaveToDatabase = async () => {
        if (!editableData) return;
        const mutationUserId = currentUserId;
        let persisted = false;
        let refreshed = false;


        setIsSaving(true);

        try {
            // Get session from localStorage



            const sector = "JobPost"

            // First, save the data to database (without CV URL)
            const response = await API.apiPost("/api/jobpost/save-parsed-data", {
                ...editableData,
                sector: sector,
                cv_url: null
            });



            const result = await readResponse(response);

            if (response.ok && result.success) {
                persisted = true;
                // Data saved successfully, now upload the file to S3 if selectedFile exists


                if (selectedFile) {


                    const uploadFormData = new FormData();
                    uploadFormData.append('file', selectedFile);
                    uploadFormData.append('cv_parsing_id', result.insertedId);

                    const uploadResponse = await API.apiUpload("/api/corporate/recruiter/upload-cv", uploadFormData);



                    const uploadResult = await readResponse(uploadResponse);

                    if (!uploadResult.success) {
                        console.error("Failed to upload CV:", uploadResult.error);
                        console.error("Upload error details:", uploadResult.details);
                        console.error("Upload error name:", uploadResult.errorName);
                        console.error("Upload AWS metadata:", uploadResult.awsMetadata);
                        // Continue without CV URL if upload fails
                    }
                }

                // Refresh data from API
                await invalidateCandidates(mutationUserId);
                refreshed = true;
                setSuccessModalOpen(false);
                setEditableData(null);

                setSelectedFile(null); // Reset file after successful save
                alert("Data saved to database successfully!");
            } else if (result.success === false && result.error === 'Data already exists') {
                // Show duplicate modal with existing candidate data and conversations

                setDuplicateData(result);
                setDuplicateModalOpen(true);
                // Keep selectedFile as is - user can try again with different data
            } else if (result.success === false && result.error === 'Already exists by same user') {
                // Same user already has this candidate - show alert
                alert("This candidate already exists in your database!");
                setSelectedFile(null);
            } else if (response.status === 409) {
                const duplicateMessage = result.existing_user_name
                    ? `Data already exists! User: ${result.existing_user_name}`
                    : (result.details || "A record with this name, email, and mobile already exists");
                console.error("409 Conflict error:", result);
                // Keep selectedFile as is - user might want to try again with different data
            } else {
                console.error("Save error:", result);
                alert("Failed to save data: " + (result.error || "Unknown error"));

                setSelectedFile(null); // Reset file on error
            }
        } catch (error) {
            console.error("Error saving data:", error);
            alert("Error saving data: " + error.message);
            setSelectedFile(null); // Reset file on error
        } finally {
            if (persisted && !refreshed) await invalidateCandidates(mutationUserId);
            setIsSaving(false);
        }
    };

    const handleEditableChange = (field, value) => {
        setEditableData(prev => ({ ...prev, [field]: value }));
    };

    // NAVIGATE TO NEW PAGE ON ROW/BUTTON CLICK
    const navigateToHistory = (candidateId) => {
        const scroller = tableScrollRef.current;
        if (scroller) {
            const viewport = scroller.getBoundingClientRect();
            const visibleTop = viewport.top + scroller.clientTop + tableHeaderHeight;
            // Ignore overscan and any focused row retained outside the viewport.
            const anchor = Array.from(scroller.querySelectorAll('tr[data-candidate-id]')).find(row => {
                const rect = row.getBoundingClientRect();
                return rect.bottom > visibleTop && rect.top < viewport.top + scroller.clientTop + scroller.clientHeight;
            });
            saveParsingScroll({
                top: scroller.scrollTop,
                left: scroller.scrollLeft,
                anchorId: anchor?.dataset.candidateId ?? null,
                anchorOffset: anchor ? anchor.getBoundingClientRect().top - visibleTop : 0,
            });
        }
        // Redirects to /recruiter/candidate-history/[id]
        router.push(`/jobpost/parsing/history/${candidateId}`);
    };

    return (
        <div className="h-full min-h-0 flex flex-col overflow-hidden bg-[#f8fafc] font-['Calibri'] p-4 md:p-2 relative"
            onWheelCapture={stopScrollRestoration} onPointerDownCapture={stopScrollRestoration}
            onTouchStartCapture={stopScrollRestoration} onKeyDownCapture={stopScrollRestoration}>

            {/* --- COMPACT HEADER & UPLOAD SECTION (SINGLE ROW) --- */}
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-4 mb-6 flex flex-col xl:flex-row items-center justify-between gap-6 animate-in fade-in zoom-in-95 duration-500">

                {/* Left: Header Info */}
                <div className="shrink-0 flex flex-col items-center xl:items-start text-center xl:text-left">
                    <h1 className="text-xl font-black text-[#0f172a] uppercase tracking-tight flex items-center gap-2">
                        <div className="w-8 h-8 bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center shrink-0">
                            <UploadCloud size={18} />
                        </div>
                        CV Parsing Engine
                    </h1>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1.5 ml-0 xl:ml-10">
                        Auto-Extract Resumes & Process
                    </p>
                </div>

                {/* Right: Tools (Drag & Drop + Settings) */}
                <div className="flex-1 w-full flex flex-col sm:flex-row items-center gap-4 xl:justify-end">

                    {/* Compact Dropzone */}
                    <div
                        onClick={handleBrowseClick}
                        onDragOver={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.add('border-blue-400', 'bg-blue-100');
                        }}
                        onDragLeave={(e) => {
                            e.preventDefault();
                            e.currentTarget.classList.remove('border-blue-400', 'bg-blue-100');
                        }}
                        onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            e.currentTarget.classList.remove('border-blue-400', 'bg-blue-100');
                            const file = e.dataTransfer.files?.[0];
                            if (file && (file.type === 'application/pdf' || file.type === 'application/msword' || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || file.type === 'image/jpeg' || file.type === 'image/jpg' || file.type === 'image/png')) {

                                setSelectedFile(file);
                            }
                        }}
                        className="w-full sm:max-w-md border-2 border-dashed border-blue-200 bg-blue-50/50 rounded-xl p-2.5 flex items-center justify-between gap-4 transition-colors hover:bg-blue-50 cursor-pointer"
                    >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-8 h-8 bg-white rounded-full shadow-sm flex items-center justify-center text-blue-500 shrink-0">
                                <FileText size={16} />
                            </div>
                            <div className="text-left min-w-0 flex-1">
                                <p className="text-[11px] font-black text-slate-700 uppercase tracking-widest leading-none truncate">
                                    {selectedFile ? selectedFile.name : "Drop CV Here"}
                                </p>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider mt-1 truncate">
                                    {selectedFile ? formatFileSize(selectedFile.size) : "(PDF/DOC/IMG)"}
                                </p>
                            </div>
                        </div>
                        <button
                            onClick={(e) => {
                                e.stopPropagation();
                                handleBrowseClick();
                            }}
                            className="bg-white border border-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-[10px] font-bold hover:border-blue-300 hover:text-blue-600 transition-colors cursor-pointer"
                        >
                            Browse
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                            onChange={handleFileChange}
                            className="hidden"
                        />
                    </div>

                    {/* Source Dropdown */}
                    <select
                        value={selectedPortal}
                        onChange={(e) => setSelectedPortal(e.target.value)}
                        className="w-full sm:w-auto bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold rounded-lg px-3 py-2.5 outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                    >
                        <option value="">Select Portal</option>
                        <option value="Naukri">Naukri</option>
                        <option value="Indeed">Indeed</option>
                        <option value="Maven">Maven</option>
                        <option value="Other">Other</option>
                    </select>

                    {/* Parse Button */}
                    <button
                        onClick={handleUploadClick}
                        disabled={isParsing || !selectedFile || !selectedPortal}
                        className="w-full sm:w-auto flex items-center justify-center gap-2 bg-[#103c7f] hover:bg-blue-900 text-white px-5 py-2.5 rounded-lg text-xs font-black uppercase tracking-widest shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                        {isParsing ? <Loader2 size={14} className="animate-spin" /> : <UploadCloud size={14} />}
                        {isParsing ? "Extracting..." : "Parse CV"}
                    </button>

                </div>

            </div>

            {/* --- PARSED DATA TABLE --- */}
            <div className="flex-1 min-h-0 flex flex-col bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-500">
                {isLoading ? (
                    <>
                        <span role="status" className="sr-only">
                            Loading CV data...
                        </span>

                        <div aria-busy="true"
                            className="flex-1 min-h-0 overflow-hidden">

                            <table aria-hidden="true"
                                className="w-full text-left border-collapse whitespace-nowrap min-w-[1300px]">

                                <thead className="bg-white border-b-2 border-slate-100">
                                    <tr>
                                        {[
                                            "CV",
                                            "Latest Status",
                                            "Latest Profile",
                                            "Remarks",
                                            "Portal Info",
                                            "Candidate Details",
                                            "Location / Gender",
                                            "Qualification",
                                            "Experience / Company",
                                            "Top Skills",
                                            "All Skills & Companies",
                                            "Actions"
                                        ].map(label => (
                                            <th key={label}
                                                className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                                                {label}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>

                                <tbody className="divide-y divide-slate-100">
                                    {Array.from({ length: 8 }, (_, row) => (
                                        <tr key={row} className="h-[80px]">
                                            {[
                                                "h-8 w-8 rounded-full",
                                                "h-4 w-16",
                                                "h-4 w-20",
                                                "h-4 w-28",
                                                "h-4 w-16",
                                                "h-4 w-24",
                                                "h-4 w-24",
                                                "h-4 w-20",
                                                "h-4 w-24",
                                                "h-4 w-20",
                                                "h-4 w-24",
                                                "h-8 w-16"
                                            ].map((shape, column) => (
                                                <td key={column} className="py-3 px-4">
                                                    <span className={`bg-gray-200 rounded motion-safe:animate-pulse block ${shape}`} />
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                ) : initialError ? (
                    <div role="alert" className="p-6 text-sm text-red-700">
                        Unable to load CV parsing data.
                        <button type="button" onClick={() => { void candidatesQuery.refetch(); }} className="ml-3 underline">Retry</button>
                    </div>
                ) : (
                    <>
                        {backgroundError && (
                            <div role="alert" className="px-5 py-2 text-xs text-amber-700">
                                Could not update CV data. Showing the last loaded data.
                                <button type="button" onClick={() => { void candidatesQuery.refetch(); }} className="ml-2 underline">Retry</button>
                            </div>
                        )}
                        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/80 flex justify-between items-center">
                            <h3 className="text-sm font-black text-slate-800 uppercase tracking-widest flex items-center gap-2">
                                <CheckCircle2 size={16} className="text-emerald-500" /> Parsed Candidates Queue
                            </h3>
                            <div className="flex items-center gap-3">
                                {candidatesQuery.isFetching && candidatesQuery.data !== undefined && (
                                    <span role="status" className="text-xs text-slate-500">Updating...</span>
                                )}
                                {/* Search */}
                                <div className="flex items-center gap-1">
                                    <Search size={12} className="text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search name/email/mobile"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="text-[10px] font-bold text-slate-700 bg-white border border-slate-200 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer w-40"
                                    />
                                </div>
                                {/* Profile Search */}
                                <div className="flex items-center gap-1">
                                    <User size={12} className="text-slate-400" />
                                    <input
                                        type="text"
                                        placeholder="Search profile/job title"
                                        value={profileQuery}
                                        onChange={(e) => setProfileQuery(e.target.value)}
                                        className="text-[10px] font-bold text-slate-700 bg-white border border-slate-200 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer w-40"
                                    />
                                </div>
                                {/* From Date */}
                                <div className="flex items-center gap-1">
                                    <Calendar size={12} className="text-slate-400" />
                                    <input
                                        type="date"
                                        value={fromDate}
                                        onChange={(e) => setFromDate(e.target.value)}
                                        className="text-[10px] font-bold text-slate-700 bg-white border border-slate-200 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                    />
                                </div>
                                <span className="text-slate-400 text-xs">to</span>
                                {/* To Date */}
                                <input
                                    type="date"
                                    value={toDate}
                                    onChange={(e) => setToDate(e.target.value)}
                                    className="text-[10px] font-bold text-slate-700 bg-white border border-slate-200 rounded px-2 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                />
                                {/* Status Filter */}
                                <select
                                    className="text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded px-3 py-1.5 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                >
                                    <option value="">All Status</option>
                                    {statusOptions.map(status => (
                                        <option key={status} value={status}>{status}</option>
                                    ))}
                                </select>
                                <span className="bg-white border border-slate-200 text-slate-600 text-[10px] font-black px-3 py-1.5 rounded-lg uppercase tracking-widest shadow-sm">
                                    Total: {filteredParsedData.length} / {parsedData.length}
                                </span>
                            </div>
                        </div>

                        {/* Wrapper div for both Vertical and Horizontal scrolling */}
                        <div ref={tableScrollRef} className="flex-1 min-h-0 overflow-x-auto overflow-y-auto custom-scrollbar pb-4 relative">
                            <table className="w-full text-left border-collapse whitespace-nowrap min-w-[1300px]"
                                aria-rowcount={filteredParsedData.length + 1}
                                style={columnWidths ? { tableLayout: 'fixed', minWidth: tableMinWidth } : undefined}>
                                {columnWidths && (
                                    <colgroup>
                                        {columnWidths.map((width, index) => <col key={index} style={{ width: width + '%' }} />)}
                                    </colgroup>
                                )}

                                {/* Sticky Header */}
                                <thead ref={tableHeadRef} className="sticky top-0 z-20">
                                    <tr className="bg-white border-b-2 border-slate-100">
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky left-0 bg-white z-30 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] w-[40px] min-w-[40px] max-w-[40px] text-center">CV</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[60px] min-w-[60px]">Latest Status</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[80px] min-w-[80px]">Latest Profile</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[120px] min-w-[120px]">Remarks</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[60px] min-w-[60px]">Portal Info</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[90px] min-w-[90px]">Candidate Details</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[100px] min-w-[100px]">Location / Gender</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[80px] min-w-[80px]">Qualification</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[100px] min-w-[100px]">Experience / Company</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[100px] min-w-[100px]">Top Skills</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest w-[100px] min-w-[100px]">All Skills & Companies</th>
                                        <th className="py-3 px-4 text-[10px] font-black text-slate-400 uppercase tracking-widest sticky right-0 bg-slate-50 z-30 shadow-[-2px_0_5px_-2px_rgba(0,0,0,0.05)] text-center border-l border-slate-200 w-[100px] min-w-[100px] max-w-[100px]">Actions</th>
                                    </tr>
                                </thead>

                                <tbody className="divide-y divide-slate-100 bg-white"
                                    onFocusCapture={event => {
                                        const candidateRow = event.target.closest('tr[data-candidate-id]');
                                        if (candidateRow) {
                                            setFocusedCandidateId(filteredParsedData[Number(candidateRow.dataset.index)].id);
                                        }
                                    }}
                                    onBlurCapture={event => {
                                        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedCandidateId(null);
                                    }}>
                                    {virtualRows.flatMap((virtualRow, virtualIndex) => {
                                        const row = filteredParsedData[virtualRow.index];
                                        const previousEnd = virtualIndex === 0
                                            ? tableHeaderHeight
                                            : virtualRows[virtualIndex - 1].end;
                                        // A retained focused row can make ranges non-contiguous.
                                        return [renderRowSpacer('gap-' + row.id, virtualRow.start - previousEnd), (
                                            <tr
                                                key={row.id}
                                                ref={rowVirtualizer.measureElement}
                                                data-index={virtualRow.index}
                                                data-candidate-id={row.id}
                                                aria-rowindex={virtualRow.index + 2}
                                                onClick={() => navigateToHistory(row.id)} // Clicking ROW redirects to new page
                                                className={`hover:bg-blue-50/30 transition-colors group cursor-pointer ${row.is_shared ? 'bg-blue-100' : ''}`}
                                            >

                                                {/* 1. CV View Button (Sticky Left) */}
                                                <td className="py-3 px-4 sticky left-0 bg-white group-hover:bg-blue-50/30 transition-colors z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] text-center w-[30px] min-w-[30px] max-w-[30px]">
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation(); // Prevents row click
                                                            if (row.cvUrl) {
                                                                // Try to open in modal first
                                                                setSelectedCandidateCV(row);
                                                                setCvModalOpen(true);
                                                            } else {
                                                                // If no CV URL, show alert
                                                                alert("No CV available for this candidate");
                                                            }
                                                        }}
                                                        className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 hover:bg-blue-100 flex items-center justify-center mx-auto transition-colors"
                                                        title={row.cvUrl ? "View Original CV" : "No CV Available"}
                                                    >
                                                        <File size={14} />
                                                    </button>
                                                </td>

                                                {/* 2. Latest Candidate Status */}
                                                <td className="py-3 px-4 w-[60px] min-w-[60px] max-w-[60px]">
                                                    <div className="flex flex-col">
                                                        <span className="text-[10px] font-bold text-indigo-600 uppercase truncate" title={row.latest_status}>{row.latest_status || '-'}</span>
                                                        <span className="text-[9px] font-medium text-slate-500 mt-0.5 truncate" title={row.latest_user}>{row.latest_user || '-'}</span>
                                                        <span className="text-[8px] font-medium text-slate-400 mt-0.5 truncate">{row.latest_date || '-'}</span>
                                                    </div>
                                                </td>

                                                {/* 2a. Latest Profile (Job Title) */}
                                                <td className="py-3 px-4 w-[80px] min-w-[80px] max-w-[80px]">
                                                    <p className="text-[10px] font-bold text-slate-700 truncate" title={row.latest_profile}>{row.latest_profile || '-'}</p>
                                                </td>

                                                {/* 2b. Remarks */}
                                                <td className="py-3 px-4 w-[120px] min-w-[120px] max-w-[120px]">
                                                    <p className="text-[9px] text-slate-600 italic truncate" title={row.latest_remarks}>
                                                        {row.latest_remarks ? `"${row.latest_remarks}"` : 'No remarks'}
                                                    </p>
                                                </td>

                                                {/* 2 & 3. Portal & Portal Date */}
                                                <td className="py-3 px-4 w-[80px] min-w-[60px] max-w-[60px]">
                                                    <p className="text-[11px] font-black text-[#103c7f] uppercase truncate" title={row.portal}>{row.portal}</p>
                                                    <p className="text-[10px] font-bold text-slate-500 mt-0.5 truncate">{row.portalDate}</p>
                                                </td>

                                                {/* 4, 5 & 6. Name, Email, Mobile */}
                                                <td className="py-3 px-4 w-[100px] min-w-[100px] max-w-[100px]">
                                                    <p className="text-xs font-black text-slate-800 truncate" title={row.name}>{row.name}</p>
                                                    <div className="flex flex-col text-[10px] text-slate-500 font-bold mt-0.5 gap-0.5">
                                                        <span className="flex items-center gap-1 truncate" title={row.mobile}><Search size={9} /> {row.mobile}</span>
                                                        <span className="lowercase text-blue-500 truncate" title={row.email}>{row.email}</span>
                                                    </div>
                                                </td>

                                                {/* 7 & 8. Location & Gender */}
                                                <td className="py-3 px-4 w-[100px] min-w-[100px] max-w-[100px]">
                                                    <p className="text-xs font-bold text-slate-700 flex items-center gap-1 truncate" title={row.location}><MapPin size={10} className="text-slate-400 shrink-0" />{row.location}</p>
                                                    <p className="text-[10px] font-bold text-slate-500 mt-1 uppercase tracking-wider truncate">{row.gender}</p>
                                                </td>

                                                {/* 9 & 13. Qualification & College */}
                                                <td className="py-3 px-4 w-[100px] min-w-[100px] max-w-[100px]">
                                                    <p className="text-[11px] font-black text-slate-700 truncate" title={row.qualification}>{row.qualification}</p>
                                                    <p className="text-[10px] font-bold text-slate-500 mt-0.5 truncate" title={row.collegeName}>{row.collegeName}</p>
                                                </td>

                                                {/* 10 & 12. Experience & Recent Company */}
                                                <td className="py-3 px-4 w-[100px] min-w-[100px] max-w-[100px]">
                                                    <span className="bg-orange-50 text-orange-700 border border-orange-100 px-2 py-0.5 rounded text-[10px] font-black tracking-widest truncate inline-block max-w-full" title={row.experience}>{row.experience}</span>
                                                    <p className="text-[10px] font-bold text-slate-500 mt-1.5 truncate" title={row.recentCompany}>{row.recentCompany}</p>
                                                </td>

                                                {/* 11. Top Skills */}
                                                <td className="py-3 px-4 w-[100px] min-w-[100px] max-w-[100px]">
                                                    <div className="flex flex-wrap gap-1 overflow-hidden max-h-[40px]">
                                                        {row.topSkills?.split(',').map((skill, i) => (
                                                            <span key={i} className="bg-slate-100 text-slate-600 text-[9px] font-bold px-1.5 py-0.5 rounded truncate max-w-[90px]" title={skill.trim()}>{skill.trim()}</span>
                                                        ))}
                                                    </div>
                                                </td>

                                                {/* 14 & 15. All Skills & All Companies (Truncated) */}
                                                <td className="py-3 px-4 w-[100px] min-w-[100px] max-w-[100px]">
                                                    <div className="text-[9px] font-bold text-slate-400 mb-1 truncate" title={row.allSkills}>
                                                        <span className="text-slate-600">Skills:</span> {row.allSkills}
                                                    </div>
                                                    <div className="text-[9px] font-bold text-slate-400 truncate" title={row.allCompanies}>
                                                        <span className="text-slate-600">Comps:</span> {row.allCompanies}
                                                    </div>
                                                </td>

                                                {/* 16. Action (History Button) */}
                                                <td className="py-3 px-4 sticky right-0 bg-slate-50 group-hover:bg-blue-50 transition-colors z-10 border-l border-slate-200 shadow-[-2px_0_5px_-2px_rgba(0,0,0,0.05)] w-[60px] min-w-[60px] max-w-[60px]">
                                                    <div className="flex items-center justify-center">
                                                        <button
                                                            onClick={(e) => {
                                                                e.stopPropagation(); // Prevents double firing since row is also clickable
                                                                navigateToHistory(row.id);
                                                            }}
                                                            className="flex items-center gap-1.5 px-3 py-2 bg-[#103c7f] text-white rounded hover:bg-blue-900 transition-colors font-black text-[10px] uppercase tracking-widest shadow-sm truncate max-w-full"
                                                        >
                                                            <History size={12} className="shrink-0" /> <span className="truncate">History</span>
                                                        </button>
                                                    </div>
                                                </td>

                                            </tr>
                                        )];
                                    })}
                                    {renderRowSpacer('bottom', virtualRows.length
                                        ? totalRowHeight - (virtualRows[virtualRows.length - 1].end - tableHeaderHeight)
                                        : totalRowHeight)}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>

            {/* CV Preview Modal with iframe */}
            {cvModalOpen && selectedCandidateCV && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                    <div className="w-full max-w-5xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[90vh] animate-in zoom-in-95 duration-200">
                        <div className="bg-slate-800 text-white p-4 flex justify-between items-center shrink-0">
                            <h2 className="text-sm font-black uppercase tracking-widest flex items-center gap-2">
                                <FileText size={18} /> Original Resume: {selectedCandidateCV.name}
                            </h2>
                            <div className="flex items-center gap-3">
                                {selectedCandidateCV.cvUrl && (
                                    <a
                                        href={selectedCandidateCV.cvUrl}
                                        className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-bold transition-colors"
                                        download={`${selectedCandidateCV.name}_CV.pdf`}
                                    >
                                        <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                                        </svg>
                                        Download
                                    </a>
                                )}
                                <button onClick={() => setCvModalOpen(false)} className="text-slate-400 hover:text-white transition-colors">
                                    <X size={20} />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 bg-slate-200 flex items-center justify-center p-2">
                            {selectedCandidateCV.cvUrl ? (
                                <CVPreview url={selectedCandidateCV.cvUrl} name={selectedCandidateCV.name} />
                            ) : (
                                <div className="text-center text-slate-500">
                                    <File size={48} className="mx-auto mb-4 opacity-50" />
                                    <p className="text-lg font-black uppercase tracking-widest mb-1">No CV Available</p>
                                    <p className="text-xs font-bold">{"This candidate's CV has not been uploaded yet"}</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Success Modal */}
            {successModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                    <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
                        <div className="bg-gradient-to-r from-emerald-500 to-teal-600 text-white p-6 flex flex-col items-center justify-center shrink-0">
                            <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center mb-4">
                                <CheckCircle2 size={32} className="text-white" />
                            </div>
                            <h2 className="text-lg font-black uppercase tracking-widest text-center">
                                CV Parsed Successfully!
                            </h2>
                            <p className="text-sm text-white/80 mt-2">
                                Data for <span className="font-bold">{parsedCandidateName}</span> has been inserted into the database.
                            </p>
                        </div>

                        {editableData ? (
                            <div className="p-6 overflow-y-auto flex-1">
                                <div className="grid grid-cols-2 gap-4">
                                    {/* Portal Date */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Portal Date</p>
                                        <input
                                            type="date"
                                            value={editableData.portalDate}
                                            onChange={(e) => handleEditableChange('portalDate', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Portal */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Portal</p>
                                        <select
                                            value={editableData.portal}
                                            onChange={(e) => handleEditableChange('portal', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        >
                                            <option value="Naukri">Naukri</option>
                                            <option value="Indeed">Indeed</option>
                                            <option value="Maven">Maven</option>
                                            <option value="Other">Other</option>
                                        </select>
                                    </div>

                                    {/* Name */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Name</p>
                                        <input
                                            type="text"
                                            value={editableData.name}
                                            onChange={(e) => handleEditableChange('name', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Email */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Email</p>
                                        <input
                                            type="email"
                                            value={editableData.email}
                                            onChange={(e) => handleEditableChange('email', e.target.value)}
                                            className="w-full text-sm font-bold text-blue-600 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none lowercase"
                                        />
                                    </div>

                                    {/* Mobile */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Mobile</p>
                                        <input
                                            type="text"
                                            value={editableData.mobile}
                                            onChange={(e) => handleEditableChange('mobile', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Location */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Location</p>
                                        <input
                                            type="text"
                                            value={editableData.location}
                                            onChange={(e) => handleEditableChange('location', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Gender */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Gender</p>
                                        <select
                                            value={editableData.gender}
                                            onChange={(e) => handleEditableChange('gender', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        >
                                            <option value="Male">Male</option>
                                            <option value="Female">Female</option>
                                            <option value="Other">Other</option>
                                            <option value="NA">NA</option>
                                        </select>
                                    </div>

                                    {/* Qualification */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Qualification</p>
                                        <input
                                            type="text"
                                            value={editableData.qualification}
                                            onChange={(e) => handleEditableChange('qualification', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Experience */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Experience</p>
                                        <input
                                            type="text"
                                            value={editableData.experience}
                                            onChange={(e) => handleEditableChange('experience', e.target.value)}
                                            className="w-full text-sm font-bold text-orange-600 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Recent Company */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Recent Company</p>
                                        <input
                                            type="text"
                                            value={editableData.recentCompany}
                                            onChange={(e) => handleEditableChange('recentCompany', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* College */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">College</p>
                                        <input
                                            type="text"
                                            value={editableData.collegeName}
                                            onChange={(e) => handleEditableChange('collegeName', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Top Skills */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Top Skills</p>
                                        <input
                                            type="text"
                                            value={editableData.topSkills}
                                            onChange={(e) => handleEditableChange('topSkills', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Designation */}
                                    <div className="bg-slate-50 rounded-lg p-3">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Designation</p>
                                        <input
                                            type="text"
                                            value={editableData.designation}
                                            onChange={(e) => handleEditableChange('designation', e.target.value)}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border-b border-slate-300 focus:border-blue-500 outline-none"
                                        />
                                    </div>

                                    {/* Skills - Full Width */}
                                    <div className="bg-slate-50 rounded-lg p-3 col-span-2">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">All Skills</p>
                                        <textarea
                                            value={editableData.allSkills}
                                            onChange={(e) => handleEditableChange('allSkills', e.target.value)}
                                            rows={2}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border border-slate-300 rounded p-2 focus:border-blue-500 outline-none resize-none"
                                        />
                                    </div>

                                    {/* Companies - Full Width */}
                                    <div className="bg-slate-50 rounded-lg p-3 col-span-2">
                                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">All Companies</p>
                                        <textarea
                                            value={editableData.allCompanies}
                                            onChange={(e) => handleEditableChange('allCompanies', e.target.value)}
                                            rows={2}
                                            className="w-full text-sm font-bold text-slate-800 bg-transparent border border-slate-300 rounded p-2 focus:border-blue-500 outline-none resize-none"
                                        />
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="p-6 text-center">
                                <p className="text-sm text-slate-500">No parsed data available. Please check the console for errors.</p>
                            </div>
                        )}

                        <div className="p-6 border-t border-slate-100 shrink-0">
                            <div className="flex gap-3">
                                <button
                                    onClick={() => {
                                        setSuccessModalOpen(false);
                                        setEditableData(null);

                                        setSelectedFile(null); // Reset file when canceling
                                    }}
                                    className="flex-1 bg-slate-200 hover:bg-slate-300 text-slate-700 px-6 py-3 rounded-lg text-sm font-black uppercase tracking-widest transition-colors cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSaveToDatabase}
                                    disabled={isSaving}
                                    className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white px-6 py-3 rounded-lg text-sm font-black uppercase tracking-widest transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                                >
                                    {isSaving ? (
                                        <>
                                            <Loader2 size={16} className="animate-spin" />
                                            Please wait...!
                                        </>
                                    ) : (
                                        "Yes, Save in Database"
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Duplicate Candidate Modal */}
            {duplicateModalOpen && duplicateData && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                    <div className="w-full max-w-3xl bg-white rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
                        <div className="bg-amber-500 text-white p-5 flex justify-between items-center shrink-0">
                            <div>
                                <h2 className="text-base font-black uppercase tracking-widest flex items-center gap-2">
                                    <AlertCircle size={18} /> Candidate Already Exists
                                </h2>
                                <p className="text-xs font-bold text-white/80 mt-1">
                                    Added by: {duplicateData.existing_user_name}
                                </p>
                            </div>
                            <button onClick={() => setDuplicateModalOpen(false)} className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors">
                                <X size={18} />
                            </button>
                        </div>

                        {/* Interaction History Only */}
                        <div className="flex-1 overflow-y-auto p-4 bg-slate-50/30">
                            <h3 className="text-xs font-black text-slate-500 uppercase tracking-widest mb-3">Interaction History</h3>
                            {duplicateData.conversations && duplicateData.conversations.length > 0 ? (
                                <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                                    {duplicateData.conversations.map((conv, idx) => (
                                        <div key={conv.conversation_id || idx} className="bg-white border border-slate-200 rounded-lg p-3">
                                            <div className="flex items-center gap-2 mb-2">
                                                <User size={12} className="text-slate-400" />
                                                <span className="text-xs font-black text-slate-700 uppercase">
                                                    {conv.users?.name || conv.user_id || 'Unknown'}
                                                </span>
                                            </div>
                                            <div className="flex flex-wrap gap-3 text-[10px] mb-2">
                                                <div>
                                                    <span className="text-slate-400 font-bold">Status: </span>
                                                    <span className={`px-1.5 py-0.5 rounded font-black ${conv.candidate_status === 'Shortlisted' ? 'bg-amber-100 text-amber-700' :
                                                            conv.candidate_status === 'Conversion' ? 'bg-green-100 text-green-700' :
                                                                conv.candidate_status === 'Interview' ? 'bg-blue-100 text-blue-700' :
                                                                    'bg-slate-100 text-slate-600'
                                                        }`}>{conv.candidate_status || '-'}</span>
                                                </div>
                                                <div>
                                                    <span className="text-slate-400 font-bold">Rel. Exp: </span>
                                                    <span className="font-bold text-slate-700">{conv.relevant_exp || '-'}</span>
                                                </div>
                                                <div>
                                                    <span className="text-slate-400 font-bold">Curr CTC: </span>
                                                    <span className="font-bold text-slate-700">{conv.curr_ctc || '-'}</span>
                                                </div>
                                                <div>
                                                    <span className="text-slate-400 font-bold">Exp CTC: </span>
                                                    <span className="font-bold text-emerald-600">{conv.exp_ctc || '-'}</span>
                                                </div>
                                                <div>
                                                    <span className="text-slate-400 font-bold">Calling Date: </span>
                                                    <span className="font-bold text-slate-700">{conv.calling_date || '-'}</span>
                                                </div>
                                            </div>
                                            {conv.remarks && (
                                                <p className="text-[10px] font-medium text-slate-600 italic border-l-2 border-slate-300 pl-2">
                                                    {conv.remarks}
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-center py-8 text-slate-400">
                                    <MessageSquare size={24} className="mx-auto mb-2 opacity-50" />
                                    <p className="text-xs font-bold">No interactions yet</p>
                                </div>
                            )}
                        </div>

                        {/* Footer - Two Buttons */}
                        <div className="p-4 border-t border-slate-100 bg-white flex justify-center gap-3 shrink-0">
                            <button
                                onClick={() => {
                                    setDuplicateModalOpen(false);
                                    setDuplicateData(null);
                                }}
                                className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-6 py-2.5 rounded-lg text-xs font-black uppercase tracking-widest transition-colors cursor-pointer"
                            >
                                Close
                            </button>
                            <button
                                onClick={async () => {
                                    const mutationUserId = currentUserId;
                                    setIsAddingToParsing(true);
                                    try {


                                        const response = await API.apiPut('/api/corporate/recruiter/add-to-parsing', {
                                            candidate_id: duplicateData.existing_candidate.id
                                        });

                                        const result = await readResponse(response);

                                        if (response.ok && result.success) {
                                            await invalidateCandidates(mutationUserId);
                                            alert("Added to your parsing data!");
                                            setDuplicateModalOpen(false);
                                            setDuplicateData(null);
                                            setSelectedFile(null);
                                        } else {
                                            alert(result.message || "Failed to add");
                                        }
                                    } catch (error) {
                                        console.error("Error adding to parsing:", error);
                                        alert("Failed to add");
                                    } finally {
                                        setIsAddingToParsing(false);
                                    }
                                }}
                                disabled={isAddingToParsing}
                                className="bg-amber-500 hover:bg-amber-600 text-white px-6 py-2.5 rounded-lg text-xs font-black uppercase tracking-widest transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                            >
                                {isAddingToParsing ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin" />
                                        Adding...
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle2 size={14} /> Add in my Parsing Data
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}
