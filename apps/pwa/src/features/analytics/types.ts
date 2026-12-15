/** Reserved for future Gist analytics metrics. */
export type GistAnalyticsReserved = never;

export type PersonalAnalyticsFinancial = {
  earnedKobo: number;
  spentKobo: number;
  refundKobo: number;
  withdrawnKobo: number;
  pendingWithdrawalKobo: number;
};

export type PersonalAnalyticsSeriesPoint = {
  bucketDate: string;
  earnedKobo: number;
  spentKobo: number;
};

export type PersonalAnalyticsMarketplace = {
  requestsCreated: number;
  requestsFulfilled: number;
  responsesSubmitted: number;
  responsesAccepted: number;
  projectsJoined: number;
  projectsCompleted: number;
  engagementsCompleted: number;
  engagementsUnsuccessful: number;
  completionRatePercent: number | null;
};

export type PersonalAnalyticsSnapshot = {
  financial: PersonalAnalyticsFinancial;
  financialSeries: PersonalAnalyticsSeriesPoint[];
  marketplace: PersonalAnalyticsMarketplace;
  bucketUnit: 'day' | 'week';
};