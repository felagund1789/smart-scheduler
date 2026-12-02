"use client";

import { Box, Heading, Text } from "@chakra-ui/react";
import { useI18n } from "@/lib/i18n";

export function HelpScreen() {
  const { t } = useI18n();

  return <Box as="section">
    <Heading as="h2" size="lg">{t("helpTitle")}</Heading>
    <Text>{t("helpIntro")}</Text>

    <Heading as="h3" size="md" mt="6" mb="3">{t("helpQuickStartTitle")}</Heading>
    <ol>
      <li>{t("helpStepQualifications")}</li>
      <li>{t("helpStepShifts")}</li>
      <li>{t("helpStepEmployees")}</li>
      <li>{t("helpStepPositions")}</li>
      <li>{t("helpStepGenerate")}</li>
    </ol>

    <Heading as="h3" size="md" mt="6" mb="3">{t("helpRulesTitle")}</Heading>
    <ul>
      <li>{t("helpRuleShiftLength")}</li>
      <li>{t("helpRuleWeeklyShifts")}</li>
      <li>{t("helpRuleQualifications")}</li>
      <li>{t("helpRuleCoverage")}</li>
    </ul>

    <Heading as="h3" size="md" mt="6" mb="3">{t("helpScheduleTitle")}</Heading>
    <ul>
      <li>{t("helpScheduleBrowse")}</li>
      <li>{t("helpScheduleEdit")}</li>
      <li>{t("helpScheduleFeasibility")}</li>
      <li>{t("helpSchedulePrint")}</li>
    </ul>

    <Heading as="h3" size="md" mt="6" mb="3">{t("helpBackupsTitle")}</Heading>
    <Text>{t("helpBackupsText")}</Text>

    <Heading as="h3" size="md" mt="6" mb="3">{t("helpPreferencesTitle")}</Heading>
    <Text>{t("helpPreferencesText")}</Text>
  </Box>;
}
