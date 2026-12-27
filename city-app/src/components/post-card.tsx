import { useState, type ReactNode } from 'react';
import { Alert, Pressable, Share, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { Image } from 'expo-image';

import { Text, TextInput } from '@/components/text';
import { Avatar } from '@/components/avatar';
import { Icon, type IconName } from '@/components/icon';
import { Card, IconButton } from '@/components/ui';
import { Control, FontSize, Radius, Spacing, TouchSlop } from '@/constants/theme';
import { useAppState } from '@/context/app-state';
import type { Post } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { resolveImageUrl } from '@/services/api';
import { fullName, timeAgo } from '@/utils/format';
import { t } from '@/i18n';

function Action({ icon, label, color, onPress, children }: { icon?: IconName; label: string; color: string; onPress: () => void; children?: ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={TouchSlop} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
      {children ?? (icon && <Icon name={icon} size={18} color={color} />)}
      <Text numberOfLines={1} style={[styles.actionLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function PostCard({ post, residence }: { post: Post; residence: string }) {
  const theme = useTheme();
  const { resident, toggleLike, addComment, deletePost } = useAppState();
  const [showComments, setShowComments] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [draft, setDraft] = useState('');
  const heart = useSharedValue(1);
  const heartStyle = useAnimatedStyle(() => ({ transform: [{ scale: heart.get() }] }));

  const isAnnonce = post.kind === 'annonce';
  const subtitle = post.author.role === 'syndic' ? t('Syndic · {0}', residence) : t(post.author.logement ?? '');
  // The server says who may delete (author, or the residence's staff). Syndic announcements
  // are managed from the web dashboard, not from the feed.
  const isOwner = !isAnnonce && (post.canDelete ?? post.author.id === resident.id);

  function confirmDelete() {
    Alert.alert(
      t('Supprimer la publication'),
      t('Êtes-vous sûr de vouloir supprimer cette publication ? Cette action est irréversible.'),
      [
        { text: t('Annuler'), style: 'cancel' },
        {
          text: t('Supprimer'),
          style: 'destructive',
          onPress: () => {
            deletePost(post.id).catch((err: unknown) => Alert.alert(t('Suppression impossible'), t(err instanceof Error ? err.message : 'Réessayez plus tard.')));
          },
        },
      ]
    );
  }

  function like() {
    heart.set(withSequence(withTiming(1.35, { duration: 110 }), withSpring(1, { damping: 6, stiffness: 220 })));
    toggleLike(post.id);
  }

  function sendComment() {
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    addComment(post.id, text).catch((err: unknown) => {
      setDraft(text);
      Alert.alert(t('Commentaire non envoyé'), t(err instanceof Error ? err.message : 'Réessayez plus tard.'));
    });
  }

  return (
    <Card style={[styles.card, isAnnonce && { borderColor: theme.brand, borderWidth: 1 }]}>
      {isAnnonce && (
        <View style={[styles.annonceBanner, { backgroundColor: theme.brandSoft }]}>
          <Icon name="megaphone" size={14} color={theme.brandText} />
          <Text style={[styles.annonceText, { color: theme.brandText }]}>{t('Annonce officielle')}</Text>
        </View>
      )}

      <View style={styles.header}>
        <Avatar person={post.author} size={42} />
        <View style={styles.headerText}>
          <View style={styles.nameRow}>
            <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
              {fullName(post.author)}
            </Text>
            {post.author.role === 'syndic' && <Icon name="verified" size={15} color={theme.brand} />}
          </View>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {subtitle} · {timeAgo(post.createdAt)}
          </Text>
        </View>
        {isOwner && <IconButton icon="more" label={t('Options de la publication')} onPress={() => setShowMenu((s) => !s)} style={styles.more} />}
      </View>
      {isOwner && showMenu && (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Supprimer ma publication')} onPress={confirmDelete} style={({ pressed }) => [styles.deleteRow, { backgroundColor: theme.dangerSoft }, pressed && { opacity: 0.7 }]}>
          <Icon name="trash" size={18} color={theme.danger} />
          <Text style={[styles.actionLabel, { color: theme.danger }]}>{t('Supprimer')}</Text>
        </Pressable>
      )}

      <Text reading style={[styles.body, { color: theme.text }]}>{post.text}</Text>

      {post.imageUrl && (
        <View style={styles.imageContainer}>
          <Image
            source={{ uri: resolveImageUrl(post.imageUrl) }}
            style={styles.postImage}
            contentFit="cover"
            transition={250}
          />
        </View>
      )}

      {post.event && (
        <View style={[styles.event, { backgroundColor: theme.backgroundElement }]}>
          {post.event.imageUrl ? (
            <Image
              source={{ uri: resolveImageUrl(post.event.imageUrl) }}
              style={styles.eventImage}
              contentFit="cover"
              transition={200}
            />
          ) : (
            <View style={[styles.eventIcon, { backgroundColor: theme.card }]}>
              <Icon name="calendar" size={20} color={theme.brand} />
            </View>
          )}
          <View style={styles.eventText}>
            <Text reading style={[styles.eventTitle, { color: theme.text }]}>{post.event.titre}</Text>
            <Text reading style={[styles.meta, { color: theme.textSecondary }]}>
              {post.event.date} · {post.event.lieu}
            </Text>
          </View>
        </View>
      )}

      {!isAnnonce && post.likes + post.comments.length > 0 && (
        <View style={styles.stats}>
          <View style={styles.statsLeft}>
            {post.likes > 0 && (
              <>
                <View style={[styles.statsHeart, { backgroundColor: theme.brand }]}>
                  <Icon name="heartFill" size={11} color={theme.onBrand} />
                </View>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>{post.likes}</Text>
              </>
            )}
          </View>
          {post.comments.length > 0 && (
            <Pressable accessibilityRole="button" onPress={() => setShowComments((s) => !s)} hitSlop={12}>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {t(post.comments.length > 1 ? '{0} commentaires' : '{0} commentaire', post.comments.length)}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={[styles.actions, { borderColor: theme.border }]}>
        {!isAnnonce && (
          <>
            <Action label={t('J’aime')} color={post.liked ? theme.danger : theme.textSecondary} onPress={like}>
              <Animated.View style={heartStyle}>
                <Icon name={post.liked ? 'heartFill' : 'heart'} size={18} color={post.liked ? theme.danger : theme.textSecondary} />
              </Animated.View>
            </Action>
            <Action icon="comment" label={t('Commenter')} color={showComments ? theme.brandText : theme.textSecondary} onPress={() => setShowComments((s) => !s)} />
          </>
        )}
        <Action icon="share" label={t('Partager')} color={theme.textSecondary} onPress={() => Share.share({ message: `${fullName(post.author)} : ${post.text}` }).catch(() => {})} />
      </View>

      {showComments && (
        <View style={[styles.comments, { borderColor: theme.border }]}>
          {post.comments.map((c) => (
            <View key={c.id} style={styles.comment}>
              <Avatar person={c.author} size={30} />
              <View style={styles.commentBody}>
                <View style={[styles.commentBubble, { backgroundColor: theme.backgroundElement }]}>
                  <Text style={[styles.commentName, { color: theme.text }]}>{fullName(c.author)}</Text>
                  <Text reading style={[styles.commentText, { color: theme.text }]}>{c.text}</Text>
                </View>
                <Text style={[styles.commentTime, { color: theme.textMuted }]}>{timeAgo(c.createdAt)}</Text>
              </View>
            </View>
          ))}

          <View style={styles.comment}>
            <Avatar person={resident} size={30} />
            <View style={[styles.commentInput, { backgroundColor: theme.backgroundElement }]}>
              <TextInput
                accessibilityLabel={t('Écrire un commentaire…')}
                value={draft}
                onChangeText={setDraft}
                placeholder={t('Écrire un commentaire…')}
                placeholderTextColor={theme.textMuted}
                onSubmitEditing={sendComment}
                returnKeyType="send"
                maxLength={500}
                style={[styles.commentTextInput, { color: theme.text }]}
              />
              <IconButton icon="send" label={t('Envoyer le commentaire')} onPress={sendComment} disabled={!draft.trim()} color={draft.trim() ? theme.brandText : theme.textMuted} style={styles.sendComment} />
            </View>
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 0,
    overflow: 'hidden',
  },
  annonceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.three,
    paddingVertical: 8,
  },
  annonceText: {
    fontSize: FontSize.xs,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  name: {
    fontSize: FontSize.md,
    fontWeight: '700',
    flexShrink: 1,
  },
  meta: {
    fontSize: FontSize.xs,
    fontWeight: '500',
  },
  body: {
    fontSize: FontSize.md,
    lineHeight: 24,
    paddingHorizontal: Spacing.three,
    paddingTop: 12,
  },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: Spacing.three,
    marginTop: 12,
    padding: 12,
    borderRadius: Radius.md,
  },
  eventIcon: {
    width: 42,
    height: 42,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventText: {
    flex: 1,
    minWidth: 0,
  },
  eventTitle: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: Spacing.three,
    marginTop: 14,
  },
  statsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statsHeart: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap', // large text on a small phone: the last action goes below
    justifyContent: 'space-between',
    marginTop: 12,
    marginHorizontal: 12,
    paddingVertical: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    minHeight: Control.md,
    paddingHorizontal: 2,
  },
  actionLabel: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  comments: {
    gap: 12,
    paddingHorizontal: Spacing.three,
    paddingTop: 12,
    paddingBottom: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  comment: {
    flexDirection: 'row',
    gap: 10,
  },
  commentBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  commentBubble: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.md,
    borderTopLeftRadius: 4,
  },
  commentName: {
    fontSize: FontSize.sm,
    fontWeight: '700',
  },
  commentText: {
    fontSize: FontSize.sm,
    lineHeight: 20,
  },
  commentTime: {
    fontSize: FontSize.xs,
    fontWeight: '600',
    marginStart: 12,
  },
  commentInput: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingStart: 14,
    minHeight: Control.md,
    borderRadius: 22,
  },
  commentTextInput: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.md,
    paddingVertical: 8,
  },
  more: {
    marginEnd: -10,
  },
  deleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: Control.md,
    marginHorizontal: Spacing.three,
    marginTop: 12,
    borderRadius: Radius.md,
  },
  sendComment: {
    marginStart: -4,
  },
  imageContainer: {
    marginHorizontal: Spacing.three,
    marginTop: 10,
    borderRadius: Radius.lg,
    overflow: 'hidden',
  },
  postImage: {
    width: '100%',
    height: 220,
    borderRadius: Radius.lg,
  },
  eventImage: {
    width: 44,
    height: 44,
    borderRadius: Radius.md,
  },
});
