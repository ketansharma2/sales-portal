
import { supabaseServer } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'
import {
  getUser,
  getUserWithProfile
} from '@/lib/auth-helper'

export async function POST(request) {

  try {
    // Authentication - user injected by middleware (no auth calls needed!)
   
    const { user, error: authError } = getUser(request);
  
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { company, category, state, location, emp_count, reference, sourcing_date, district_city, startup ,  projection,  currently_flag } = body;

    if (!company) {
      return NextResponse.json({ error: 'Company name is required' }, { status: 400 });
    }

    const { data, error } = await supabaseServer
      .from('corporate_leadgen_leads')
      .insert({
        company,
        category,
        state,
        location,
        emp_count,
        reference,
        sourcing_date,
        district_city,
        startup,
          projection ,
          currently_flag: currently_flag === true || currently_flag === 1 || currently_flag === '1' || String(currently_flag).toLowerCase() === 'true',  // âœ… ADD
        leadgen_id: user.id
      })
      .select()
      .single();
    // perf?.query(queryStart1, 'POST', 'insert lead', 'corporate_leadgen_leads', 'insert(lead fields).select().single()', data);

    if (error) {
      console.error('Database error:', error);
      return NextResponse.json({ error: 'Failed to create lead' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: {
        client_id: data.client_id,
        company: data.company,
        category: data.category,
        state: data.state,
        location: data.location,
        projection: data.projection,
        emp_count: data.emp_count,
        reference: data.reference,
        sourcing_date: data.sourcing_date,
        district_city: data.district_city,
        startup: data.startup,
        currently_flag: data.currently_flag 
      }
    });

  } catch (error) {
    console.error('Leads POST API error:', error)
    return NextResponse.json({
      error: 'Internal server error',
      details: error.message
    }, { status: 500 })
 }
}

export async function PUT(request) {

  try {
    // Authentication - user injected by middleware (no auth calls needed!)
    
    const { user, error: authError } = getUser(request);
    // perf?.log('AUTH', 'read middleware user headers', authStart, { allowed: Boolean(user && !authError) });
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { client_id, company, category, state, location, emp_count, reference, sourcing_date, district_city, startup ,  projection,  currently_flag } = body;

    if (!client_id) {
      return NextResponse.json({ error: 'Client ID is required' }, { status: 400 });
    }

    // Check if the lead belongs to the user
    const { data: existingLead, error: fetchError } = await supabaseServer
      .from('corporate_leadgen_leads')
      .select('leadgen_id')
      .eq('client_id', client_id)
      .single();
    

    if (fetchError || !existingLead) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
    }

    if (existingLead.leadgen_id !== user.id) {
   
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }


    const { data, error } = await supabaseServer
      .from('corporate_leadgen_leads')
      .update({
        company,
        category,
        state,
        location,
        emp_count,
        reference,
        sourcing_date,
        district_city,
          projection ,
          currently_flag: currently_flag === true || currently_flag === 1 || currently_flag === '1' || String(currently_flag).toLowerCase() === 'true',
        startup
      })
      .eq('client_id', client_id)
      .select()
      .single();


    if (error) {
      return NextResponse.json({ error: 'Failed to update lead' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      data: {
        client_id: data.client_id,
        company: data.company,
        category: data.category,
        state: data.state,
        location: data.location,
        emp_count: data.emp_count,
        reference: data.reference,
        sourcing_date: data.sourcing_date,
        currently_flag: data.currently_flag 
      }
    });

  } catch (error) {
    return NextResponse.json({
      error: 'Internal server error',
      details: error.message
    }, { status: 500 })
}
}

export async function DELETE(request) {
 
  try {
    // Authentication - user injected by middleware (no auth calls needed!)
    
    const { user, error: authError } = getUser(request);
   
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { client_id } = body;

    if (!client_id) {
      return NextResponse.json({ error: 'Client ID is required' }, { status: 400 });
    }

    // Check if the lead belongs to the user
    const { data: existingLead, error: fetchError } = await supabaseServer
      .from('corporate_leadgen_leads')
      .select('leadgen_id')
      .eq('client_id', client_id)
      .single();
    // perf?.query(queryStart1, 'DELETE', 'read lead owner', 'corporate_leadgen_leads', 'select(leadgen_id).eq(client_id).single()', existingLead);

    if (fetchError || !existingLead) {
      return NextResponse.json({ error: 'Lead not found' }, { status: 404 });
    }

    if (existingLead.leadgen_id !== user.id) {
 
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }


    // Delete the lead (this will also delete related interactions due to cascade if configured)
    const { error: deleteError } = await supabaseServer
      .from('corporate_leadgen_leads')
      .delete()
      .eq('client_id', client_id);


    if (deleteError) {
      console.error('Delete error:', deleteError);
      return NextResponse.json({ error: 'Failed to delete lead' }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: 'Lead deleted successfully' });

  } catch (error) {
    console.error('Leads DELETE API error:', error);
    return NextResponse.json({
      error: 'Internal server error',
      details: error.message
    }, { status: 500 });
 }
}



export const getTargetUserId = async (supabase, currentUserId) => {
  // Current user data
  const { data: userData, error: userError } = await supabase
    .from('users')
    .select('role, sector')
    .eq('user_id', currentUserId)
    .single();

  // perf?.query(roleStart, 'getTargetUserId', 'read caller role and sector', 'users', 'select(role, sector).eq(user_id).single()', userData);
  if (userError) {
    throw userError;
  }

  const userRole = userData.role;
  const userSector = userData.sector;

  // LEADGEN + Corporate
  if (
    Array.isArray(userRole) &&
    userRole.includes('LEADGEN') &&
    userSector === 'Corporate'
  ) {
  
    return currentUserId;
  }

  // Find LEADGEN user in same sector
  const { data, error } = await supabase
    .from('users')
    .select('user_id')
    .contains('role', ['LEADGEN'])
    .eq('sector', userSector)
    .single();

  // perf?.query(sectorStart, 'getTargetUserId', 'resolve sector lead owner', 'users', 'select(user_id).contains(role).eq(sector).single()', data);
  if (error) {
    throw error;
  }

  return data.user_id;
}; 


export async function GET(request) {

  try {
    // Authentication - user injected by middleware (no auth calls needed!)

const {
  user,
  error: authError
} = getUserWithProfile(request);

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    
    // Skip RPC function and use fallback query to match dashboard logic
    // Fetch leads with their interactions ordered by created_at descending
    
    // Get date range and filters from query params
    const { searchParams } = new URL(request.url);
    const fromDate = searchParams.get('fromDate');
    const toDate = searchParams.get('toDate');
    const startupFilter = searchParams.get('startup');
      const user_id = await getTargetUserId(
                  supabaseServer,
                  user.id
                );
   
   

// Q2A - Fetch all leads
let query = supabaseServer
  .from('corporate_leadgen_leads')
  .select(`
    client_id,
    company,
    category,
    state,
    location,
    district_city,
    emp_count,
    reference,
    startup,
    projection,
    sourcing_date,
    currently_flag,
    sent_to_sm
  `, { count: 'exact' })
  .eq('leadgen_id', user_id);

// Q2B - Fetch all authorized interactions
let interactionsQuery = supabaseServer
  .from('corporate_leads_interaction')
  .select(`
    client_id,
    id,
    date,
    created_at,
    status,
    sub_status,
    remarks,
    next_follow_up,
    contact_person,
    contact_no,
    email,
    franchise_status,
    corporate_leadgen_leads!inner()
  `, { count: 'exact' })
  .eq('corporate_leadgen_leads.leadgen_id', user_id);

// Preserve existing startup filters
if (startupFilter && startupFilter !== 'All') {
  if (startupFilter === 'No') {
    query = query.or(
      'startup.ilike.no,startup.is.null'
    );

    interactionsQuery = interactionsQuery.or(
      'startup.ilike.no,startup.is.null',
      {
        referencedTable: 'corporate_leadgen_leads'
      }
    );
  }
}

// Preserve existing date filters
if (fromDate && toDate) {
  query = query
    .gte('sourcing_date', fromDate)
    .lte('sourcing_date', toDate);

  interactionsQuery = interactionsQuery
    .gte(
      'corporate_leadgen_leads.sourcing_date',
      fromDate
    )
    .lte(
      'corporate_leadgen_leads.sourcing_date',
      toDate
    );
}



// Measure each query independently
const measureQuery = async (label, queryBuilder) => {
  const start = performance.now();

  const result = await queryBuilder;

  console.log(`[${label}]`, {
    durationMs: Number(
      (performance.now() - start).toFixed(2)
    ),
    rows: result.data?.length,
    expectedRows: result.count,
    error: result.error?.message
  });

  return result;
};

const parallelStart = performance.now();

// Execute both queries simultaneously
const [leadsResult, interactionsResult] =
  await Promise.all([
    measureQuery('Q2A - LEADS', query),
    measureQuery(
      'Q2B - INTERACTIONS',
      interactionsQuery
    )
  ]);

console.log('[PARALLEL QUERY PERF]', {
  durationMs: Number(
    (performance.now() - parallelStart).toFixed(2)
  ),
  leads: leadsResult.data?.length,
  interactions: interactionsResult.data?.length
});

// Check errors
let rawError =
  leadsResult.error || interactionsResult.error;

// Prevent silently missing records
if (!rawError) {
  if (
    leadsResult.count !== leadsResult.data?.length ||
    interactionsResult.count !==
      interactionsResult.data?.length
  ) {
    rawError = new Error(
      'Incomplete data: Supabase response row limit reached'
    );
  }
}

// Merge interactions with their corresponding leads
const mergeStart = performance.now();

const interactionMap = new Map();

if (!rawError) {
  for (const interaction of interactionsResult.data || []) {
    if (!interactionMap.has(interaction.client_id)) {
      interactionMap.set(interaction.client_id, []);
    }

    interactionMap
      .get(interaction.client_id)
      .push(interaction);
  }
}

// Reconstruct original nested data structure
const rawData = rawError
  ? null
  : (leadsResult.data || []).map(lead => ({
      ...lead,
      corporate_leads_interaction:
        interactionMap.get(lead.client_id) || []
    }));

console.log('[PARALLEL MERGE PERF]', {
  durationMs: Number(
    (performance.now() - mergeStart).toFixed(2)
  )
});

    if (rawError) {
      console.error('Leads fetch error:', rawError)
      return NextResponse.json({
        error: 'Failed to fetch leads',
        details: rawError.message
      }, { status: 500 })
    }

    // Format the data - sort interactions by created_at descending (most recent first)
    // This matches the dashboard contract-count logic
  
    const formattedLeads = rawData?.map((lead) => {
   
      // Sort interactions by created_at descending (most recent first)
      const sortedInteractions = lead.corporate_leads_interaction?.sort((a, b) => {
        if (!a.created_at && !b.created_at) return 0
        if (!a.created_at) return 1
        if (!b.created_at) return -1
        return new Date(b.created_at) - new Date(a.created_at)
      }) || []
      const latestInteraction = sortedInteractions[0] || null
      
      // Check if ANY interaction has Contract Share (for filtering)
      const everContractShare = lead.corporate_leads_interaction?.some(
        interaction => interaction.sub_status === 'Contract Share'
      ) || false
      
      return {
        id: lead.client_id,
        sourcingDate: lead.sourcing_date,
        company: lead.company,
        category: lead.category,
        state: lead.state,
        location: lead.location,
        district_city: lead.district_city || '',
        empCount: lead.emp_count,
        reference: lead.reference,
        startup: lead.startup,
        currently_flag: lead.currently_flag,
        projection: lead.projection,
        status: latestInteraction?.status || 'New',
        subStatus: latestInteraction?.sub_status || 'New Lead',
        franchiseStatus: latestInteraction?.franchise_status || '',
        latestFollowup: latestInteraction?.date || null,
        remarks: latestInteraction?.remarks || '',
        nextFollowup: latestInteraction?.next_follow_up || null,
        contact_person: latestInteraction?.contact_person || '',
        contact_no: latestInteraction?.contact_no || latestInteraction?.phone || '',
        email: latestInteraction?.email || '',
        phone: latestInteraction?.contact_no || latestInteraction?.phone || '',
        isSubmitted: lead.sent_to_sm || false,
        everContractShare: everContractShare
      }
    }) || []

    
    return NextResponse.json({
      success: true,
      data: formattedLeads
    })

  } catch (error) {
    console.error('Leads GET API error:', error)
    return NextResponse.json({
      error: 'Internal server error',
      details: error.message
    }, { status: 500 })
  }
}
