import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { FeedDeskApiError } from '../../api/errors';
import type { FeedbackType } from '../../types';
import { Annotator } from '../Annotator';
import { useUi } from '../context';
import { Button, Field, Message, Row, Txt } from '../primitives';

type Shot = { uri: string; width: number; height: number };

export function FeedbackForm(props: { type: FeedbackType; onDone(): void }) {
  const { client, t, theme } = useUi();
  const { type } = props;
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [rating, setRating] = useState(0);
  const [shot, setShot] = useState<Shot | null>(null);
  const [annotating, setAnnotating] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const { screenshot } = useUi();

  if (sent) return <Message title={t('success.title')} message={t('success.message')} action={{ label: t('action.close'), onPress: props.onDone }} />;

  const capture = async () => {
    setCapturing(true);
    setError(null);
    try {
      const result = await screenshot.capture();
      if (!result) throw new Error('capture');
      setShot(result);
      if (client.canAnnotate) setAnnotating(true);
    } catch {
      setError(t('screenshot.failed'));
    } finally {
      setCapturing(false);
    }
  };

  if (annotating && shot && client.config.svg && client.config.viewShot) {
    return (
      <Annotator
        image={shot}
        svg={client.config.svg}
        viewShot={client.config.viewShot}
        onCancel={() => setAnnotating(false)}
        onDone={(image) => {
          setShot(image);
          setAnnotating(false);
        }}
      />
    );
  }

  const submit = async () => {
    if (!message.trim()) {
      setFieldError(t('form.message.required'));
      return;
    }
    setFieldError(null);
    setError(null);
    setSending(true);
    try {
      await client.feedback.submit({
        type,
        message,
        ...(title.trim() ? { title } : {}),
        ...(type === 'general' && rating ? { rating } : {}),
        ...(email.trim() ? { email } : {}),
        screenshot: shot ? { uri: shot.uri, name: 'screenshot.jpg', type: 'image/jpeg' } : null,
      });
      client.track('feeddesk.feedback.sent', { type });
      if (type === 'feature') void client.board.reload().catch(() => undefined);
      setSent(true);
    } catch (e) {
      const offline = e instanceof FeedDeskApiError && e.isNetwork;
      const unavailable = e instanceof FeedDeskApiError && (e.isPlanLimit || e.status === 403);
      setError(t(offline ? 'error.offline' : unavailable ? 'error.unavailable' : 'error.generic'));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.root}>
      <Txt variant="title">{t(`type.${type}.title`)}</Txt>
      {type !== 'general' ? <Field label={t('form.title.label')} placeholder={t('form.title.placeholder')} value={title} onChangeText={setTitle} maxLength={200} /> : null}
      {type === 'general' ? (
        <View style={styles.rating}>
          <Txt variant="label">{t('form.rating.label')}</Txt>
          <Row>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable
                key={n}
                accessibilityRole="button"
                accessibilityLabel={t('form.rating.value', { rating: n })}
                accessibilityState={{ selected: rating === n }}
                onPress={() => setRating(n)}
                hitSlop={6}
              >
                <Text maxFontSizeMultiplier={1.5} style={{ fontSize: 30, color: n <= rating ? theme.accent : theme.border }}>
                  ★
                </Text>
              </Pressable>
            ))}
          </Row>
        </View>
      ) : null}
      <Field
        label={t('form.message.label')}
        placeholder={t(`form.message.placeholder.${type}`)}
        value={message}
        onChangeText={setMessage}
        multiline
        maxLength={5000}
        error={fieldError}
      />
      {!client.knownEmail ? (
        <Field
          label={t('form.email.label')}
          placeholder={t('form.email.placeholder')}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
      ) : null}
      {client.canScreenshot ? (
        shot ? (
          <Row style={[styles.shot, { borderColor: theme.border, borderRadius: theme.radius(12) }]}>
            <Image source={{ uri: shot.uri }} style={[styles.thumb, { borderRadius: theme.radius(8) }]} accessibilityLabel={t('screenshot.add')} />
            <View style={styles.flex}>
              {client.canAnnotate ? <Button kind="ghost" label={t('screenshot.edit')} onPress={() => setAnnotating(true)} /> : null}
              <Button kind="ghost" label={t('screenshot.remove')} onPress={() => setShot(null)} />
            </View>
          </Row>
        ) : (
          <Button kind="secondary" label={capturing ? t('screenshot.capturing') : t('screenshot.add')} loading={capturing} onPress={() => void capture()} />
        )
      ) : null}
      {error ? <Txt color={theme.danger}>{error}</Txt> : null}
      <Button label={sending ? t('action.sending') : t('action.send')} loading={sending} onPress={() => void submit()} />
      <Txt variant="caption" muted center>
        {t('privacy.note')}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 14 },
  rating: { gap: 6 },
  shot: { borderWidth: 1, padding: 8 },
  thumb: { width: 64, height: 110, backgroundColor: '#000' },
  flex: { flex: 1 },
});
