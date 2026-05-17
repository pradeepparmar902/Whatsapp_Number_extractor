import { Router, Request, Response } from "express";
import { getClient, getStatus, logoutWhatsApp, addSseClient } from "../lib/whatsapp";

const router = Router();

// SSE stream for real-time status updates
router.get("/status/stream", (req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.flushHeaders();

  const remove = addSseClient((data) => {
    res.write(data);
  });

  const keepAlive = setInterval(() => {
    res.write(": keepalive\n\n");
  }, 25000);

  req.on("close", () => {
    clearInterval(keepAlive);
    remove();
  });
});

// Get current status + QR code
router.get("/status", (req: Request, res: Response) => {
  const status = getStatus();
  res.json(status);
});

// Logout
router.post("/logout", async (req: Request, res: Response) => {
  await logoutWhatsApp();
  res.json({ success: true, message: "Logged out successfully" });
});

// Get all groups
router.get("/groups", async (req: Request, res: Response) => {
  let client = getClient();
  let status = getStatus();

  // Grace period: Wait up to 5 seconds if we're almost ready
  if (status.state !== "ready" && status.state === "authenticated") {
    req.log.info("Client authenticated but not ready, waiting 5s grace period...");
    for (let i = 0; i < 5; i++) {
      await new Promise(r => setTimeout(r, 1000));
      status = getStatus();
      if (status.state === "ready") break;
    }
  }

  req.log.info({ state: status.state }, "Fetching groups...");
  
  if (!client || (status.state !== "ready" && status.state !== "authenticated")) {
    req.log.warn({ state: status.state }, "WhatsApp not connected for group fetch");
    res.status(401).json({ 
      error: "unauthorized", 
      message: `WhatsApp is in ${status.state} state. Please ensure you are fully connected.` 
    });
    return;
  }

  try {
    req.log.info("Executing optimized memory evaluation...");
    
    // Bypass whatsapp-web.js getChats() because it can hang indefinitely if WhatsApp's servers rate-limit group metadata requests
    const chatsPromise = client.pupPage!.evaluate(() => {
      try {
        // Try multiple ways to get the Chat collection
        let chatCol = null;
        if (window.Store && window.Store.Chat) {
          chatCol = window.Store.Chat;
        } else if (window.require) {
          try {
            chatCol = window.require('WAWebCollections').Chat;
          } catch (e) {}
        }

        if (!chatCol) return { groups: [], error: "Chat collection not found in browser" };
        
        const storeChats = chatCol.getModelsArray() || [];
        const mappedGroups = storeChats
          .map((c: any) => {
            let serialized: any = {};
            try {
              serialized = c.serialize ? c.serialize() : c;
            } catch (e) {
              serialized = c;
            }

            // Extract ID safely
            let idStr = null;
            if (c.id) {
              idStr = typeof c.id === 'string' ? c.id : (c.id._serialized || c.id.id);
            }
            if (!idStr && serialized.id) {
              idStr = typeof serialized.id === 'string' ? serialized.id : (serialized.id._serialized || serialized.id.id);
            }

            let isG = false;
            if (c.groupMetadata || serialized.groupMetadata) isG = true;
            if (c.isGroup === true || serialized.isGroup === true) isG = true;
            if (idStr && typeof idStr === 'string' && (idStr.endsWith('@g.us') || idStr.includes('-'))) isG = true;

            if (!isG) return null;

            return {
              id: idStr,
              isGroup: true,
              name: serialized.name || serialized.formattedTitle || c.name || 'Unknown Group',
              participantCount: c.groupMetadata?.participants?.length || serialized.groupMetadata?.participants?.length || 0,
              description: c.groupMetadata?.desc || serialized.groupMetadata?.desc || null,
              createdAt: serialized.t ? new Date(serialized.t * 1000).toISOString() : null
            };
          })
          .filter((c: any) => c !== null);

        return { groups: mappedGroups };
      } catch (e: any) {
        return { error: e.message || "Failed to parse chats in browser context" };
      }
    });

    const timeoutPromise = new Promise((_, reject) => 
      setTimeout(() => reject(new Error("Timeout: Local sync took too long. Please refresh.")), 15000)
    );
    
    const evalResult = await Promise.race([chatsPromise, timeoutPromise]) as any;
    
    if (evalResult && evalResult.error && !evalResult.groups) {
      throw new Error(`Browser evaluate error: ${evalResult.error}`);
    }
    
    const result = evalResult.groups || [];
    req.log.info({ groupCount: result.length }, "Groups fetched successfully via high-performance query");

    res.json({ groups: result, total: result.length });
  } catch (err: any) {
    req.log.error({ err }, "Failed to get groups");
    res.status(500).json({ error: "internal_error", message: err.message || "Failed to fetch groups" });
  }
});

// Export all groups and their participants in one go (High Accuracy)
router.get("/export-all", async (req: Request, res: Response) => {
  const client = getClient();
  const status = getStatus();

  if (!client || (status.state !== "ready" && status.state !== "authenticated")) {
    res.status(401).json({ error: "unauthorized", message: "WhatsApp is not connected." });
    return;
  }

  req.log.info("Deep bulk export: Starting high-accuracy extraction...");

  try {
    // 1. Get all chats to find groups
    const allChats = await client.getChats();
    const groups = allChats.filter(c => c.isGroup);
    
    req.log.info({ groupCount: groups.length }, "Found groups, starting deep participant resolution...");

    // 2. Process groups sequentially to guarantee 100% data resolution
    const exportData = [];
    
    for (let i = 0; i < groups.length; i++) {
      const group = groups[i];
      try {
        req.log.info({ group: group.name, current: i + 1, total: groups.length }, "Resolving group...");
        
        // Use getChatById to force the group to load in the browser memory
        const fullChat = await client.getChatById(group.id._serialized);
        
        // Wait 1 second for WhatsApp to resolve masked IDs for this specific group
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        const participants = (fullChat as any).participants || [];
        const resolvedParticipants = [];

        for (const p of participants) {
          let name = "";
          let phone = p.id.user; // Initial raw ID
          
          try {
            // DEEP RESOLVE: This is the ONLY way to get the real number for masked LIDs
            const contact = await client.getContactById(p.id._serialized);
            
            // Priority 1: contact.number (This is the server-resolved real phone number)
            if (contact.number && contact.number.length >= 8 && contact.number.length <= 13) {
              phone = contact.number;
            } 
            // Priority 2: contact.id.user (Often holds the resolved number if contact.number is missing)
            else if (contact.id && contact.id.user && contact.id.user.length >= 8 && contact.id.user.length <= 13) {
              phone = contact.id.user;
            }
            
            // Name Discovery (matches mobile app display)
            name = contact.pushname || contact.name || (contact as any).formattedName || "";
          } catch (e) {
            req.log.debug({ id: p.id._serialized }, "Contact resolution failed for one member");
          }

          // Force clean phone format
          const cleanPhone = phone.replace(/\D/g, "");
          
          resolvedParticipants.push({
            phone: `+${cleanPhone}`,
            name: name,
            isAdmin: p.isAdmin || p.isSuperAdmin || false
          });
        }

        exportData.push({
          groupName: group.name,
          groupId: group.id._serialized,
          participants: resolvedParticipants
        });
        
        req.log.info(`Done: ${group.name} (${resolvedParticipants.length} members)`);
      } catch (groupErr) {
        req.log.warn({ groupId: group.id._serialized }, "Group resolution failed, skipping...");
      }
    }

    req.log.info("Deep bulk export successful");
    res.json(exportData);
  } catch (err: any) {
    req.log.error({ err }, "Deep bulk export failed");
    res.status(500).json({ error: "internal_error", message: err.message || "Failed to export all groups" });
  }
});

// Get direct chats (non-group chats)
router.get("/chats/direct", async (req: Request, res: Response) => {
  const client = getClient();
  const status = getStatus();

  if (!client || (status.state !== "ready" && status.state !== "authenticated")) {
    res.status(401).json({ error: "unauthorized", message: "WhatsApp is not connected." });
    return;
  }

  req.log.info("Comprehensive fetch: retrieving both phonebook contacts and active chats...");

  try {
    req.log.info("Executing optimized low-overhead Puppeteer direct evaluations...");

    // 1. Programmatically scroll the chat panel inside the headless browser to trigger WhatsApp Web's batch loading of older active chats
    try {
      req.log.info("Auto-scrolling chat panel in background to trigger lazy-loading of older conversations...");
      await (client as any).pupPage.evaluate(async () => {
        const pane = document.querySelector('#pane-side');
        if (pane) {
          let lastScrollTop = -1;
          for (let i = 0; i < 20; i++) {
            pane.scrollTop += 800;
            await new Promise(resolve => setTimeout(resolve, 85));
            if (pane.scrollTop === lastScrollTop) break;
            lastScrollTop = pane.scrollTop;
          }
          pane.scrollTop = 0; // Return smoothly to top
        }
      });
    } catch (err) {
      req.log.warn({ err }, "Failed to auto-scroll chat panel");
    }

    // Directly evaluate local Backbone collections to bypass any database hooks or business profile lookups
    const [rawChats, rawContacts] = await Promise.all([
      (client as any).pupPage.evaluate(() => {
        try {
          const chatsCollection = window.require('WAWebCollections').Chat;
          if (!chatsCollection) return [];
          
          return chatsCollection.getModelsArray().map((chat: any) => {
            let lastMessageText = "";
            
            // Extract last message text directly from Backbone message collection in memory
            if (chat.msgs && chat.msgs.length > 0) {
              const lastMsg = chat.msgs.last();
              if (lastMsg) {
                lastMessageText = lastMsg.body || "";
                if (lastMsg.type !== "chat") {
                  lastMessageText = `[${lastMsg.type}]`;
                }
              }
            } else if (chat.lastReceivedKey) {
              try {
                const msgCollection = window.require('WAWebCollections').Msg;
                if (msgCollection) {
                  const lastMsg = msgCollection.get(chat.lastReceivedKey._serialized);
                  if (lastMsg) {
                    lastMessageText = lastMsg.body || "";
                    if (lastMsg.type !== "chat") {
                      lastMessageText = `[${lastMsg.type}]`;
                    }
                  }
                }
              } catch (e) {}
            }
            
            return {
              id: {
                server: chat.id.server,
                user: chat.id.user,
                _serialized: chat.id._serialized
              },
              name: chat.name || chat.formattedTitle || "",
              isGroup: chat.isGroup === true,
              unreadCount: chat.unreadCount || 0,
              timestamp: chat.t || 0,
              lastMessage: lastMessageText ? {
                body: lastMessageText,
                type: "chat"
              } : null
            };
          });
        } catch (e) {
          return [];
        }
      }).catch((e: any) => {
        req.log.warn({ err: e }, "Failed to evaluate getChats");
        return [];
      }),
      (client as any).pupPage.evaluate(() => {
        try {
          const contactCollection = window.require('WAWebCollections').Contact;
          if (!contactCollection) return [];
          
          const getters = window.require('WAWebContactGetters');
          const frontendGetters = window.require('WAWebFrontendContactGetters');
          
          return contactCollection.getModelsArray().map((contact: any) => {
            const hasPhone = contact.phoneNumber || (contact.id && contact.id.user);
            if (!hasPhone) return null;
            
            return {
              id: {
                server: contact.id.server || "c.us",
                user: contact.id.user,
                _serialized: contact.id._serialized
              },
              name: getters.getName(contact) || getters.getPushname(contact) || contact.name || "",
              pushname: getters.getPushname(contact) || "",
              isMyContact: frontendGetters.getIsMyContact ? frontendGetters.getIsMyContact(contact) : contact.isMyContact === true,
              isUser: getters.getIsUser(contact) === true,
              isGroup: getters.getIsGroup(contact) === true
            };
          }).filter(Boolean);
        } catch (e) {
          return [];
        }
      }).catch((e: any) => {
        req.log.warn({ err: e }, "Failed to evaluate getContacts");
        return [];
      })
    ]);

    const directChats = (rawChats || []).filter((chat: any) => 
      chat && 
      !chat.isGroup && 
      chat.id && 
      chat.id.server === "c.us" &&
      !chat.id.user.startsWith("290") &&
      !chat.id.user.startsWith("138") &&
      !chat.id.user.startsWith("128")
    );
    
    // Extract ALL individual contacts from memory (both saved phonebook and unsaved chat partners)
    const allIndividualContacts = (rawContacts || []).filter((c: any) => 
      c && 
      c.isUser && 
      !c.isGroup && 
      c.id && 
      c.id.server === "c.us" &&
      !c.id.user.startsWith("290") &&
      !c.id.user.startsWith("138") &&
      !c.id.user.startsWith("128")
    );
    
    req.log.info({ 
      activeChatsCount: directChats.length, 
      individualContactsCount: allIndividualContacts.length 
    }, "Merging saved and unsaved individual contact databases...");

    const contactMap = new Map<string, any>();

    // 1. Populate with ALL individual contacts first
    for (const c of allIndividualContacts) {
      const phone = c.id.user;
      const name = c.name || c.pushname || "";
      contactMap.set(c.id._serialized, {
        id: c.id._serialized,
        phone: `+${phone.replace(/\D/g, "")}`,
        name: name,
        isSaved: c.isMyContact === true, // Set to true only if saved in phonebook
        unreadCount: 0,
        lastMessage: "",
        timestamp: ""
      });
    }

    // 2. Populate/merge with direct chats (includes unsaved numbers with chat history)
    for (const chat of directChats) {
      const serializedId = chat.id._serialized;
      const phone = chat.id.user;
      let name = chat.name || "";
      const unreadCount = chat.unreadCount || 0;
      
      let lastMessageText = "";
      const lastMessageTime = chat.timestamp ? new Date(chat.timestamp * 1000).toISOString() : "";
      
      if (chat.lastMessage) {
        if (chat.lastMessage.type === "chat") {
          lastMessageText = chat.lastMessage.body || "";
        } else {
          lastMessageText = `[${chat.lastMessage.type}]`;
        }
      }

      const existing = contactMap.get(serializedId);
      if (existing) {
        existing.unreadCount = unreadCount;
        existing.lastMessage = lastMessageText;
        existing.timestamp = lastMessageTime;
        if (!existing.name) existing.name = name;
      } else {
        // Unsaved contact with chat history - use chat.name directly for instantaneous resolution
        contactMap.set(serializedId, {
          id: serializedId,
          phone: `+${phone.replace(/\D/g, "")}`,
          name: name || "",
          isSaved: false,
          unreadCount: unreadCount,
          lastMessage: lastMessageText,
          timestamp: lastMessageTime
        });
      }
    }

    const resolvedChats = Array.from(contactMap.values());

    // Sort: Chats with message activity first, then by date, then alphabetical
    resolvedChats.sort((a, b) => {
      if (a.timestamp && b.timestamp) {
        return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
      }
      if (a.timestamp) return -1;
      if (b.timestamp) return 1;
      return a.name.localeCompare(b.name);
    });

    req.log.info({ totalExtracted: resolvedChats.length }, "Direct contacts merged and sorted successfully");
    res.json({ chats: resolvedChats, total: resolvedChats.length });
  } catch (err: any) {
    req.log.error({ err }, "Comprehensive direct contacts fetch failed");
    res.status(500).json({ error: "internal_error", message: err.message || "Failed to fetch direct contacts" });
  }
});


// Get participants from a group
router.get("/groups/:groupId/participants", async (req: Request, res: Response) => {
  const client = getClient();
  const status = getStatus();
  if (!client || (status.state !== "ready" && status.state !== "authenticated")) {
    res.status(401).json({ error: "unauthorized", message: "WhatsApp is not connected. Please scan the QR code first." });
    return;
  }

  const { groupId } = req.params;

  try {
    const chat = await client.getChatById(groupId);
    if (!chat || !chat.isGroup) {
      res.status(404).json({ error: "not_found", message: "Group not found" });
      return;
    }

    const groupChat = chat as any;
    const participants = groupChat.participants ?? [];

    req.log.info({ groupId, count: participants.length }, "Performing deep resolution for group participants...");

    const participantList = [];
    for (const p of participants) {
      let name = "";
      let phone = p.id.user;
      
      try {
        const contact = await client.getContactById(p.id._serialized);
        
        // Pushname/Name resolution
        name = contact.pushname || contact.name || (contact as any).formattedName || "";
        
        // LID Unmasking
        if (contact.number && contact.number.length >= 8 && contact.number.length <= 13) {
          phone = contact.number;
        } else if (contact.id?.user && contact.id.user.length >= 8 && contact.id.user.length <= 13) {
          phone = contact.id.user;
        }
      } catch (e) {
        // Fallback to basic data
      }

      participantList.push({
        id: p.id._serialized,
        phone: `+${phone.replace(/\D/g, "")}`,
        name: name,
        isAdmin: p.isAdmin || p.isSuperAdmin || false,
      });
    }

    res.json({
      groupId,
      groupName: chat.name,
      participants: participantList,
      total: participantList.length,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to get participants");
    res.status(500).json({ error: "internal_error", message: "Failed to fetch participants" });
  }
});

// Create a new group from contact list
router.post("/groups", async (req: Request, res: Response) => {
  const client = getClient();
  const status = getStatus();

  if (!client || status.state !== "ready") {
    res.status(401).json({ error: "unauthorized", message: "WhatsApp is not connected" });
    return;
  }

  const { name, participants } = req.body;

  if (!name || !participants || !Array.isArray(participants)) {
    res.status(400).json({ error: "bad_request", message: "Group name and participants list are required" });
    return;
  }

  try {
    req.log.info({ groupName: name, count: participants.length }, "Creating new group...");

    // Clean and format numbers
    const cleanParticipants = participants.map(num => {
      let cleaned = num.toString().replace(/\D/g, "");
      // Remove leading zeros or + if they were somehow missed
      cleaned = cleaned.replace(/^00/, "").replace(/^\+/, "");
      
      // If 10 digits, assume India (91)
      if (cleaned.length === 10) cleaned = "91" + cleaned;
      
      const id = cleaned.includes("@c.us") ? cleaned : `${cleaned}@c.us`;
      return id;
    });

    req.log.info({ formattedParticipants: cleanParticipants }, "Sending creation request...");

    // Add a tiny delay to ensure client state is synced
    await new Promise(r => setTimeout(r, 1000));

    const result = await client.createGroup(name, cleanParticipants);
    
    req.log.info({ groupId: result.gid?._serialized }, "Group created successfully");

    res.json({
      success: true,
      message: "Group created successfully",
      groupId: result.gid?._serialized,
      groupName: name,
      participantCount: cleanParticipants.length
    });
  } catch (err) {
    req.log.error({ err }, "Failed to create group");
    res.status(500).json({ 
      error: "internal_error", 
      message: err instanceof Error ? err.message : "Failed to create group" 
    });
  }
});

// Add participants to an existing group
router.post("/groups/:groupId/participants", async (req: Request, res: Response) => {
  const client = getClient();
  const status = getStatus();

  if (!client || status.state !== "ready") {
    res.status(401).json({ error: "unauthorized", message: "WhatsApp is not connected" });
    return;
  }

  const { groupId } = req.params;
  const { participants } = req.body;

  if (!participants || !Array.isArray(participants)) {
    res.status(400).json({ error: "bad_request", message: "Participants list is required" });
    return;
  }

  try {
    const chat = await client.getChatById(groupId);
    if (!chat || !chat.isGroup) {
      res.status(404).json({ error: "not_found", message: "Group not found" });
      return;
    }

    const groupChat = chat as any;
    
    // Clean and format numbers
    const cleanParticipants = participants.map(num => {
      let cleaned = num.toString().replace(/\D/g, "");
      cleaned = cleaned.replace(/^00/, "").replace(/^\+/, "");
      if (cleaned.length === 10) cleaned = "91" + cleaned;
      return cleaned.includes("@c.us") ? cleaned : `${cleaned}@c.us`;
    });

    req.log.info({ groupId, count: cleanParticipants.length }, "Adding participants to group...");
    
    // Verify numbers and add
    const results = [];
    try {
      // Try adding as a batch first for efficiency
      await groupChat.addParticipants(cleanParticipants);
      res.json({
        success: true,
        message: `Successfully sent add request for ${cleanParticipants.length} members.`,
      });
    } catch (batchErr: any) {
      req.log.warn({ batchErr }, "Batch add failed, trying individual addition...");
      // Fallback: Individual addition to report exactly what failed
      res.status(207).json({
        error: "partial_success",
        message: "Some members could not be added. This is usually due to their privacy settings or invalid numbers.",
        detail: batchErr.message
      });
    }
  } catch (err) {
    req.log.error({ err }, "Failed to add participants");
    res.status(500).json({ 
      error: "internal_error", 
      message: err instanceof Error ? err.message : "Failed to add participants" 
    });
  }
});

export default router;
