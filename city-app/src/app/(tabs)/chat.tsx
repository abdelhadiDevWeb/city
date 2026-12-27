import { useEffect, useMemo, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text, TextInput } from '@/components/text';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { IconButton, Pill } from '@/components/ui';
import { Brand, Control, FontSize, Ink, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import type { Author, ChatMessage } from '@/data/types';
import { t } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';
import { dayLabel, formatTime, fullName, timeAgo } from '@/utils/format';

type ChatMode = 'batiment' | 'individuel';

type Row = { type: 'day'; id: string; label: string } | { type: 'message'; id: string; message: ChatMessage; mine: boolean; first: boolean; last: boolean };

// Chronological rows (day separators + author grouping), reversed for the inverted list.
function buildRows(messages: ChatMessage[], myId: string): Row[] {
  const rows: Row[] = [];
  messages.forEach((message, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const day = dayLabel(message.createdAt);
    const newDay = !prev || dayLabel(prev.createdAt) !== day;
    if (newDay) rows.push({ type: 'day', id: `day-${message.id}`, label: day });
    const isMine = message.author.id === myId;
    rows.push({
      type: 'message',
      id: message.id,
      message,
      mine: isMine,
      first: newDay || prev?.author.id !== message.author.id,
      last: !next || next.author.id !== message.author.id || dayLabel(next.createdAt) !== day,
    });
  });
  return rows.reverse();
}

function Bubble({ row }: { row: Extract<Row, { type: 'message' }> }) {
  const theme = useTheme();
  const { message, mine, first, last } = row;
  const isSyndic = message.author.role === 'syndic';

  return (
    <View style={[styles.messageRow, mine && styles.messageRowMine, { marginTop: first ? 12 : 3 }]}>
      {!mine && <View style={styles.avatarSlot}>{last && <Avatar person={message.author} size={32} />}</View>}
      <View style={[styles.bubbleColumn, mine && { alignItems: 'flex-end' }]}>
        {!mine && first && (
          <View style={styles.authorRow}>
            <Text style={[styles.author, { color: isSyndic ? theme.brandText : theme.textSecondary }]}>{fullName(message.author)}</Text>
            {isSyndic && <Pill label={t('Syndic')} tone="brand" />}
          </View>
        )}
        <View
          style={[
            styles.bubble,
            mine
              ? { backgroundColor: Brand, borderBottomEndRadius: last ? 6 : 18, borderTopEndRadius: first ? 18 : 6 }
              : { backgroundColor: theme.card, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderBottomStartRadius: last ? 6 : 18, borderTopStartRadius: first ? 18 : 6 },
          ]}>
          <Text reading style={[styles.bubbleText, { color: mine ? Ink : theme.text }]}>{message.text}</Text>
          <Text style={[styles.time, { color: mine ? Ink : theme.textMuted }]}>
            {message.failed ? t('Non envoyé · {0}', t(message.failed)) : message.pending ? t('Envoi…') : formatTime(message.createdAt)}
          </Text>
        </View>
      </View>
    </View>
  );
}

export default function ChatScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { resident, messages, sendMessage, contacts: neighbors, loadConversation } = useAppState();

  const [mode, setMode] = useState<ChatMode>('batiment');
  const [activeContact, setActiveContact] = useState<Author | null>(null);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [draft, setDraft] = useState('');
  const [showRules, setShowRules] = useState(true);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const myBatiment = resident.logement?.batiment || '';

  // Load the conversation history when a neighbour's conversation is opened.
  useEffect(() => {
    if (activeContact) void loadConversation('direct', activeContact.id).catch(() => {});
  }, [activeContact, loadConversation]);

  // Filter messages for Building Group Chat
  const batimentMessages = useMemo(() => {
    return messages.filter((m) => m.channelId === 'batiment');
  }, [messages]);

  // Filter messages for active 1-on-1 Contact
  const directMessages = useMemo(() => {
    if (!activeContact) return [];
    const myId = resident.id;
    return messages.filter((m) => {
      const isFromMeToContact = m.author.id === myId && m.recipientId === activeContact.id;
      const isFromContactToMe = m.author.id === activeContact.id && m.recipientId === myId;
      return isFromMeToContact || isFromContactToMe;
    });
  }, [messages, activeContact, resident.id]);

  const activeMessages = mode === 'batiment' ? batimentMessages : directMessages;
  const rows = buildRows(activeMessages, resident.id);

  function send() {
    const text = draft.trim();
    if (!text) return;
    if (mode === 'batiment') {
      sendMessage(text, 'batiment');
    } else if (activeContact) {
      sendMessage(text, 'direct', activeContact.id);
    }
    setDraft('');
  }

  // Get last message for each neighbor in individual list
  const neighborPreviews = useMemo(() => {
    const myId = resident.id;
    return neighbors.map((n) => {
      const msgs = messages.filter((m) => (m.author.id === myId && m.recipientId === n.id) || (m.author.id === n.id && m.recipientId === myId));
      const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      return { neighbor: n, lastMessage: lastMsg };
    });
  }, [messages, resident.id, neighbors]);

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {/* Top Main Header */}
      <View style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={styles.headerInner}>
          {mode === 'individuel' && activeContact ? (
            <View style={styles.directHeaderRow}>
              <IconButton icon="chevronLeft" size={24} color={theme.text} label={t('Retour aux conversations')} onPress={() => setActiveContact(null)} style={styles.backButton} />
              <Avatar person={activeContact} size={38} />
              <View style={styles.headerText}>
                <View style={styles.directNameRow}>
                  <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                    {fullName(activeContact)}
                  </Text>
                  {activeContact.role === 'syndic' && <Pill label={t('Syndic')} tone="brand" />}
                </View>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
                  {t(activeContact.logement || 'Résident')}
                </Text>
              </View>
            </View>
          ) : (
            <>
              <View style={[styles.groupIcon, { backgroundColor: mode === 'batiment' ? theme.brandSoft : theme.backgroundElement }]}>
                <Icon name={mode === 'batiment' ? 'building' : 'chat'} size={22} color={theme.brand} />
              </View>
              <View style={styles.headerText}>
                <Text style={[styles.title, { color: theme.text }]}>
                  {mode === 'batiment' ? t('Groupe {0}', myBatiment) : t('Discussions privées')}
                </Text>
                <View style={styles.presence}>
                  <View style={[styles.onlineDot, { backgroundColor: theme.success }]} />
                  <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                    {mode === 'batiment' ? t('Voisins de votre bâtiment · En direct') : t('Échanges directs avec vos voisins')}
                  </Text>
                </View>
              </View>
            </>
          )}

          {mode === 'individuel' && !activeContact && (
            <IconButton icon="plus" color={theme.brandText} label={t('Nouvelle discussion')} onPress={() => setShowNewChatModal(true)} style={{ backgroundColor: theme.brandSoft }} />
          )}
        </View>

        {/* Mode Selector Tabs: Mon Bâtiment vs Chats privés */}
        {!activeContact && (
          <View style={[styles.tabBar, { backgroundColor: theme.backgroundElement }]}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'batiment' }}
              onPress={() => setMode('batiment')}
              style={[styles.tabItem, mode === 'batiment' && [styles.tabItemActive, { backgroundColor: theme.card, shadowColor: '#000' }]]}
            >
              <Icon name="building" size={16} color={mode === 'batiment' ? theme.brand : theme.textMuted} />
              <Text style={[styles.tabLabel, { color: mode === 'batiment' ? theme.text : theme.textMuted, fontWeight: mode === 'batiment' ? '800' : '600' }]}>
                {t('Mon Bâtiment')}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'individuel' }}
              onPress={() => setMode('individuel')}
              style={[styles.tabItem, mode === 'individuel' && [styles.tabItemActive, { backgroundColor: theme.card, shadowColor: '#000' }]]}
            >
              <Icon name="person" size={16} color={mode === 'individuel' ? theme.brand : theme.textMuted} />
              <Text style={[styles.tabLabel, { color: mode === 'individuel' ? theme.text : theme.textMuted, fontWeight: mode === 'individuel' ? '800' : '600' }]}>
                {t('Chats privés')}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Pinned Info Banner for Building Chat */}
        {mode === 'batiment' && showRules && (
          <View style={[styles.pinned, { backgroundColor: theme.backgroundElement }]}>
            <Icon name="megaphone" size={16} color={theme.brand} />
            <Text reading style={[styles.pinnedText, { color: theme.textSecondary }]}>
              <Text reading style={{ fontWeight: '800', color: theme.text }}>{t('Groupe Bâtiment')} · </Text>
              {t('Échanges réservés aux résidents du {0}. Restez courtois 🙏', myBatiment)}
            </Text>
            <IconButton icon="close" size={18} label={t('Masquer le message épinglé')} onPress={() => setShowRules(false)} style={styles.pinnedClose} />
          </View>
        )}
      </View>

      {/* BODY CONTENT: If individual mode without active contact, show conversations list. Otherwise show message thread. */}
      {mode === 'individuel' && !activeContact ? (
        <ScrollView contentContainerStyle={styles.directoryList}>
          <View style={styles.directoryHeader}>
            <Text style={[styles.sectionTitle, { color: theme.textSecondary }]}>{t('Vos voisins & contacts')}</Text>
            <Text style={[styles.sectionCount, { color: theme.textMuted }]}>{t(neighbors.length > 1 ? '{0} contacts' : '{0} contact', neighbors.length)}</Text>
          </View>

          {neighborPreviews.map(({ neighbor, lastMessage }) => (
            <Pressable
              key={neighbor.id}
              onPress={() => setActiveContact(neighbor)}
              style={({ pressed }) => [
                styles.contactCard,
                { backgroundColor: theme.card, borderColor: theme.border },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Avatar person={neighbor} size={46} />
              <View style={styles.contactDetails}>
                <View style={styles.contactTopRow}>
                  <Text style={[styles.contactName, { color: theme.text }]} numberOfLines={1}>
                    {fullName(neighbor)}
                  </Text>
                  {neighbor.role === 'syndic' && <Pill label={t('Syndic')} tone="brand" />}
                  {lastMessage && (
                    <Text style={[styles.contactTime, { color: theme.textMuted }]}>
                      {timeAgo(lastMessage.createdAt)}
                    </Text>
                  )}
                </View>
                <Text style={[styles.contactApartment, { color: theme.textSecondary }]} numberOfLines={1}>
                  {t(neighbor.logement || 'Résident')}
                </Text>
                <Text style={[styles.contactSnippet, { color: lastMessage ? theme.textSecondary : theme.brandText }]} numberOfLines={1}>
                  {lastMessage ? lastMessage.text : t('Envoyer un premier message 👋')}
                </Text>
              </View>
              <Icon name="chevronRight" size={16} color={theme.textMuted} />
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <>
          <FlatList
            inverted={rows.length > 0}
            data={rows}
            keyExtractor={(row) => row.id}
            renderItem={({ item }) =>
              item.type === 'day' ? (
                <View style={styles.day}>
                  <Text style={[styles.dayText, { color: theme.textSecondary, backgroundColor: theme.backgroundElement }]}>{item.label}</Text>
                </View>
              ) : (
                <Bubble row={item} />
              )
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={[styles.emptyTitle, { color: theme.text }]}>{t('Aucun message pour le moment')}</Text>
                <Text reading style={[styles.emptySub, { color: theme.textSecondary }]}>
                  {mode === 'batiment'
                    ? t('Discutez directement avec vos voisins du {0}.', myBatiment)
                    : t('Démarrez votre conversation privée avec {0}.', activeContact ? fullName(activeContact) : t('votre voisin'))}
                </Text>
              </View>
            }
            contentContainerStyle={[styles.list, rows.length === 0 && { flexGrow: 1, justifyContent: 'center' }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
          />

          <View style={[styles.composer, { backgroundColor: theme.card, borderColor: theme.border, paddingBottom: keyboardVisible ? 10 : Math.max(insets.bottom, 10) }]}>
            <View style={[styles.inputWrap, { backgroundColor: theme.backgroundElement }]}>
              <TextInput
                accessibilityLabel={t('Message')}
                value={draft}
                onChangeText={setDraft}
                placeholder={
                  mode === 'batiment'
                    ? t('Message au groupe {0}…', myBatiment)
                    : t('Écrire à {0}…', activeContact ? activeContact.prenom : t('votre voisin'))
                }
                placeholderTextColor={theme.textMuted}
                multiline
                maxLength={1000}
                style={[styles.input, { color: theme.text }]}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('Envoyer')}
              onPress={send}
              disabled={!draft.trim()}
              style={({ pressed }) => [styles.send, { backgroundColor: draft.trim() ? Brand : theme.backgroundSelected, transform: [{ scale: pressed ? 0.92 : 1 }] }]}>
              <Icon name="send" size={18} color={draft.trim() ? Ink : theme.textMuted} />
            </Pressable>
          </View>
        </>
      )}

      {/* Directory Modal to pick a neighbor */}
      <Modal
        visible={showNewChatModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowNewChatModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <View style={styles.modalHeader}>
              <View style={styles.headerText}>
                <Text style={[styles.modalTitle, { color: theme.text }]}>{t('Nouvelle discussion privée')}</Text>
                <Text style={[styles.modalSub, { color: theme.textSecondary }]}>
                  {t('Choisissez un voisin ou le syndic pour échanger en tête-à-tête')}
                </Text>
              </View>
              <IconButton icon="close" label={t('Fermer')} onPress={() => setShowNewChatModal(false)} />
            </View>

            <ScrollView contentContainerStyle={styles.modalDirectoryList}>
              {neighbors.map((n) => (
                <Pressable
                  key={n.id}
                  onPress={() => {
                    setActiveContact(n);
                    setShowNewChatModal(false);
                  }}
                  style={({ pressed }) => [
                    styles.directoryItem,
                    { backgroundColor: theme.backgroundElement },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Avatar person={n} size={42} />
                  <View style={styles.directoryInfo}>
                    <View style={styles.directNameRow}>
                      <Text style={[styles.directoryName, { color: theme.text }]}>{fullName(n)}</Text>
                      {n.role === 'syndic' && <Pill label={t('Syndic')} tone="brand" />}
                    </View>
                    <Text style={[styles.directorySub, { color: theme.textSecondary }]}>{t(n.logement || 'Résident')}</Text>
                  </View>
                  <Icon name="chat" size={18} color={theme.brand} />
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    paddingHorizontal: Spacing.three,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  headerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  directHeaderRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backButton: {
    marginStart: -10,
    marginEnd: -6,
  },
  directNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  groupIcon: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  presence: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  subtitle: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: Radius.lg,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: Control.md,
    paddingHorizontal: 6,
    borderRadius: Radius.md,
  },
  tabItemActive: {
    elevation: 2,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  tabLabel: {
    textAlign: 'center',
    flexShrink: 1,
    fontSize: FontSize.sm,
  },
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingStart: 12,
    paddingVertical: 4,
    borderRadius: Radius.md,
  },
  pinnedClose: {
    marginStart: -10,
  },
  pinnedText: {
    flex: 1,
    fontSize: FontSize.xs,
    lineHeight: 18,
  },
  directoryList: {
    padding: Spacing.three,
    gap: 10,
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    width: '100%',
  },
  directoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  sectionTitle: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionCount: {
    fontSize: FontSize.xs,
    fontWeight: '600',
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  contactDetails: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  contactTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  contactName: {
    fontSize: FontSize.sm,
    fontWeight: '700',
    flexShrink: 1,
  },
  contactTime: {
    fontSize: FontSize.xs,
    marginStart: 'auto',
  },
  contactApartment: {
    fontSize: FontSize.xs,
    fontWeight: '500',
  },
  contactSnippet: {
    fontSize: FontSize.xs,
    marginTop: 2,
  },
  list: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  day: {
    alignItems: 'center',
    marginVertical: Spacing.three,
  },
  dayText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  messageRowMine: {
    justifyContent: 'flex-end',
  },
  avatarSlot: {
    width: 32,
  },
  bubbleColumn: {
    maxWidth: '78%',
    gap: 4,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginStart: 4,
  },
  author: {
    fontSize: FontSize.xs,
    fontWeight: '700',
  },
  bubble: {
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 7,
    borderRadius: 18,
  },
  bubbleText: {
    fontSize: FontSize.md,
    lineHeight: 24,
  },
  time: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    alignSelf: 'flex-end',
    marginTop: 2,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputWrap: {
    flex: 1,
    borderRadius: 22,
    paddingHorizontal: 16,
    minHeight: Control.md,
    justifyContent: 'center',
  },
  input: {
    fontSize: FontSize.md,
    maxHeight: 120,
    paddingVertical: 10,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    padding: Spacing.five,
    alignItems: 'center',
    textAlign: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: FontSize.sm,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    maxHeight: '80%',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.three,
  },
  modalTitle: {
    fontSize: FontSize.lg,
    fontWeight: '800',
  },
  modalSub: {
    fontSize: FontSize.xs,
    marginTop: 2,
  },
  modalDirectoryList: {
    gap: 8,
    paddingBottom: 20,
  },
  directoryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: Radius.lg,
  },
  directoryInfo: {
    flex: 1,
    gap: 2,
  },
  directoryName: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  directorySub: {
    fontSize: FontSize.xs,
  },
});
