/**
 * /addchl Command
 *
 * Allows authorized users to create a channel in a server.
 * Options:
 *   - name (required string): Name of the new channel
 *   - type (optional integer choice): Text, Voice, Category, Announcement, Stage, Forum (default: Text)
 *   - category (optional channel): Category to place the new channel under
 *   - topic (optional string): Channel description / topic
 *   - reason (optional string): Audit log reason
 * Requires the bot to be present in the server with Manage Channels permission.
 */

const {
  SlashCommandBuilder,
  ApplicationIntegrationType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  ChannelType
} = require('discord.js');
const logger = require('../utils/logger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('addchl')
    .setDescription('Create a new channel in the server (requires Manage Channels permission)')
    // Configured for both User Install and Guild Install
    .setIntegrationTypes(
      ApplicationIntegrationType.UserInstall,
      ApplicationIntegrationType.GuildInstall
    )
    // Interaction context: Servers (Guild) only
    .setContexts(InteractionContextType.Guild)
    .addStringOption((option) =>
      option
        .setName('name')
        .setDescription('Name of the new channel')
        .setRequired(true)
        .setMinLength(1)
        .setMaxLength(100)
    )
    .addIntegerOption((option) =>
      option
        .setName('type')
        .setDescription('Type of channel to create (optional; default: Text)')
        .setRequired(false)
        .addChoices(
          { name: 'Text Channel', value: ChannelType.GuildText },
          { name: 'Voice Channel', value: ChannelType.GuildVoice },
          { name: 'Category', value: ChannelType.GuildCategory },
          { name: 'Announcement Channel', value: ChannelType.GuildAnnouncement },
          { name: 'Stage Voice Channel', value: ChannelType.GuildStageVoice },
          { name: 'Forum Channel', value: ChannelType.GuildForum }
        )
    )
    .addChannelOption((option) =>
      option
        .setName('category')
        .setDescription('Category to place the new channel under (optional)')
        .addChannelTypes(ChannelType.GuildCategory)
        .setRequired(false)
    )
    .addStringOption((option) =>
      option
        .setName('topic')
        .setDescription('Topic / description for the channel (optional)')
        .setRequired(false)
        .setMaxLength(1024)
    )
    .addStringOption((option) =>
      option
        .setName('reason')
        .setDescription('Reason for creating the channel (optional; shown in Audit Log)')
        .setRequired(false)
        .setMaxLength(512)
    ),

  /**
   * Executes the /addchl slash command.
   * @param {import('discord.js').ChatInputCommandInteraction} interaction
   */
  async execute(interaction) {
    if (!interaction.guildId) {
      return interaction.reply({
        content: '❌ **Error**: Channels can only be created inside a Discord server.',
        flags: MessageFlags.Ephemeral
      });
    }

    const guild = interaction.guild || await interaction.client.guilds.fetch(interaction.guildId).catch(() => null);

    if (!guild) {
      return interaction.reply({
        content: '❌ **Bot Not in Server**: To create channels, the bot application must be an invited member of this server with the **Manage Channels** permission.\n\nInvite link: https://discord.com/oauth2/authorize?client_id=' + interaction.client.user.id + '&permissions=16&integration_type=0&scope=bot',
        flags: MessageFlags.Ephemeral
      });
    }

    // Check bot member permissions in this guild
    const botMember = guild.members.me || await guild.members.fetchMe().catch(() => null);

    if (!botMember || !botMember.permissions.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply({
        content: '❌ **Permission Denied**: The bot lacks the **Manage Channels** permission in this server.',
        flags: MessageFlags.Ephemeral
      });
    }

    const rawName = interaction.options.getString('name', true).trim();
    const channelType = interaction.options.getInteger('type') ?? ChannelType.GuildText;
    const categoryOption = interaction.options.getChannel('category');
    const topic = interaction.options.getString('topic');
    const reason = interaction.options.getString('reason') || `Created by ${interaction.user.tag} (${interaction.user.id}) via /addchl`;

    // Defer reply ephemerally while channel is created
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const channelData = {
        name: rawName,
        type: channelType,
        reason: reason
      };

      // Set category parent if provided (and not creating a category itself)
      if (categoryOption && channelType !== ChannelType.GuildCategory) {
        channelData.parent = categoryOption.id;
      }

      // Set topic if provided and channel supports topics
      if (topic && (channelType === ChannelType.GuildText || channelType === ChannelType.GuildAnnouncement || channelType === ChannelType.GuildForum)) {
        channelData.topic = topic;
      }

      const createdChannel = await guild.channels.create(channelData);

      logger.info(`User ${interaction.user.tag} (${interaction.user.id}) created channel #${createdChannel.name} (${createdChannel.id}, type: ${channelType}) in guild ${guild.name}`);

      return interaction.editReply({
        content: `✅ **Channel Created**: Successfully created ${channelType === ChannelType.GuildCategory ? `category **${createdChannel.name}**` : `<#${createdChannel.id}> (**${createdChannel.name}**)`}.\nReason: *${reason}*`
      });
    } catch (error) {
      logger.error('Failed to create channel:', error);
      return interaction.editReply({
        content: `❌ **Failed to create channel**: ${error.message}`
      });
    }
  }
};
