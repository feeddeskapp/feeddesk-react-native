import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useObservable, useUi } from '../context';
import { OfferCard } from '../OfferCard';
import { Button, Field, Message, Row, Txt } from '../primitives';

export function SurveyScreen() {
  const { client, t, theme } = useUi();
  useObservable(client.survey);
  const controller = client.survey;
  const step = controller.step;
  const [feature, setFeature] = useState('');

  if (!controller.survey) return <Message title={t('survey.thanks.title')} />;

  switch (step.name) {
    case 'choose':
      return (
        <View style={styles.root}>
          <Txt variant="title">{t('survey.title')}</Txt>
          <Txt muted>{t('survey.subtitle')}</Txt>
          <View accessibilityRole="radiogroup" style={styles.options}>
            {controller.survey.reasons.map((reason) => {
              const selected = step.reason === reason;
              return (
                <Pressable
                  key={reason}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, checked: selected }}
                  accessibilityLabel={t(`survey.reason.${reason}`)}
                  onPress={() => controller.select(reason)}
                  style={[styles.option, { borderRadius: theme.radius(12), borderColor: selected ? theme.brand : theme.border, backgroundColor: selected ? theme.surfaceAlt : theme.surface }]}
                >
                  <Row>
                    <View style={[styles.radio, { borderColor: selected ? theme.brand : theme.border }]}>
                      {selected ? <View style={[styles.radioDot, { backgroundColor: theme.brand }]} /> : null}
                    </View>
                    <Txt style={styles.flex}>{t(`survey.reason.${reason}`)}</Txt>
                  </Row>
                </Pressable>
              );
            })}
          </View>
          {step.reason === 'other' ? (
            <Field placeholder={t('survey.other.placeholder')} value={step.text} onChangeText={(v) => controller.setText(v)} multiline maxLength={2000} />
          ) : null}
          {step.error ? <Txt color={theme.danger}>{t('error.generic')}</Txt> : null}
          <Button label={t('action.send')} disabled={!step.reason} loading={step.submitting} onPress={() => void controller.submit()} />
        </View>
      );
    case 'offer':
      return (
        <View style={styles.root}>
          <OfferCard offer={step.offer} trackShown={false} onTap={() => controller.tapOffer()} onDismiss={() => controller.dismissOffer()} />
        </View>
      );
    case 'technical':
      return (
        <View style={styles.root}>
          <Txt variant="title">{t('survey.technical.title')}</Txt>
          {client.tabs.includes('chat') ? <Button label={t('survey.technical.chat')} onPress={() => controller.technical('chat')} /> : null}
          <Button kind={client.tabs.includes('chat') ? 'secondary' : 'primary'} label={t('survey.technical.report')} onPress={() => controller.technical('report')} />
        </View>
      );
    case 'feature':
      return (
        <View style={styles.root}>
          <Txt variant="title">{t('survey.missing.title')}</Txt>
          <Field placeholder={t('survey.missing.placeholder')} value={feature} onChangeText={setFeature} multiline maxLength={5000} />
          {step.error ? <Txt color={theme.danger}>{t('error.generic')}</Txt> : null}
          <Button label={t('action.send')} disabled={!feature.trim()} loading={step.submitting} onPress={() => void controller.submitFeature(feature)} />
          <Button kind="ghost" label={t('action.close')} onPress={() => controller.close()} />
        </View>
      );
    case 'thanks':
      return <Message title={t('survey.thanks.title')} message={t('survey.thanks.message')} action={{ label: t('action.close'), onPress: () => controller.close() }} />;
    default:
      return null;
  }
}

const styles = StyleSheet.create({
  root: { gap: 12 },
  options: { gap: 8 },
  option: { borderWidth: 1, padding: 14 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  flex: { flex: 1 },
});
