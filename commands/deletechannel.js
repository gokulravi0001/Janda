/**
 * /deletechannel Command
 *
 * Allows authorized users to delete a channel from a server.
 * Requires the bot to be present in the server with Manage Channels permission.
 */

const {
  SlashCommandBuilder,
  ApplicationIntegrationType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits
} = require('discord.js');
const logger = require('../utils/logger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('deletechannel')
    .setDescription('Delete a channel from the server (requires Manage Channels permission)')
    // Configured for both User Install and Guild Install
    .setIntegrationTypes(
      ApplicationIntegrationType.UserInstall,
      ApplicationIntegrationType.GuildInstall
    )
    // Interaction context: Servers (Guild) only
    .setContexts(InteractionContextType.Guild)
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('Channel to delete (defaults to the current channel)')
        .setRequired(false)
    )
    .addStringOption((option) =>
      option
        .setName('reason')
        .setDescription('Reason for deleting the channel (logged in Audit Log)')
        .setRequired(false)
        .setMaxLength(512)
    ),

  /**
   * Executes the /deletechannel slash command.
   * @param {import('discord.js').ChatInputCommandInteraction} interaction
   */
  async execute(interaction) {
    if (!interaction.guildId) {
      return interaction.reply({
        content: '❌ **Error**: Channels can only be deleted inside a Discord server.',
        flags: MessageFlags.Ephemeral
      });
    }

    const guild = interaction.guild || await interaction.client.guilds.fetch(interaction.guildId).catch(() => null);

    if (!guild) {
      return interaction.reply({
        content: '❌ **Bot Not in Server**: To delete channels, the bot application must be an invited member of this server with the **Manage Channels** permission.\n\nInvite link: https://discord.com/oauth2/authorize?client_id=' + interaction.client.user.id + '&permissions=16&integration_type=0&scope=bot',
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

    const channelOption = interaction.options.getChannel('channel');
    const reason = interaction.options.getString('reason') || `Deleted by ${interaction.user.tag} (${interaction.user.id}) via /deletechannel`;

    // Resolve target channel
    let targetChannel = null;
    if (channelOption) {
      targetChannel = await guild.channels.fetch(channelOption.id).catch(() => null);
    } else {
      targetChannel = interaction.channel;
    }

    if (!targetChannel) {
      return interaction.reply({
        content: '❌ **Error**: Target channel not found or cannot be accessed.',
        flags: MessageFlags.Ephemeral
      });
    }

    // Check channel specific permissions
    const channelPermissions = targetChannel.permissionsFor(botMember);
    if (!channelPermissions || !channelPermissions.has(PermissionFlagsBits.ManageChannels)) {
      return interaction.reply({
        content: `❌ **Permission Denied**: The bot does not have **Manage Channels** permission in <#${targetChannel.id}>.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (!targetChannel.deletable) {
      return interaction.reply({
        content: `❌ **Cannot Delete Channel**: **#${targetChannel.name}** cannot be deleted (it may be a protected community/rules channel or the server's primary channel).`,
        flags: MessageFlags.Ephemeral
      });
    }

    const isCurrentChannel = targetChannel.id === interaction.channelId;
    const channelName = targetChannel.name;
    const channelId = targetChannel.id;

    // CASE 1: Deleting current channel
    if (isCurrentChannel) {
      try {
        // Send ephemeral confirmation before channel disappears
        await interaction.reply({
          content: `🗑️ **Deleting Current Channel**: Deleting **#${channelName}** now...`,
          flags: MessageFlags.Ephemeral
        }).catch(() => {});

        // Send a DM notification to the user as backup confirmation
        await interaction.user.send(
          `🗑️ **Channel Deleted**: You deleted **#${channelName}** (${channelId}) in **${guild.name}**.\nReason: *${reason}*`
        ).catch(() => {});

        logger.info(`User ${interaction.user.tag} (${interaction.user.id}) deleted current channel #${channelName} (${channelId}) in guild ${guild.name}`);
        await targetChannel.delete(reason);
      } catch (error) {
        logger.error(`Failed to delete current channel ${channelId}:`, error);
        if (!interaction.replied) {
          await interaction.reply({
            content: `❌ **Failed to delete channel**: ${error.message}`,
            flags: MessageFlags.Ephemeral
          }).catch(() => {});
        }
      }
      return;
    }

    // CASE 2: Deleting another channel
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      logger.info(`User ${interaction.user.tag} (${interaction.user.id}) deleted channel #${channelName} (${channelId}) in guild ${guild.name}`);
      await targetChannel.delete(reason);

      return interaction.editReply({
        content: `🗑️ **Channel Deleted**: Successfully deleted **#${channelName}** (\`${channelId}\`).\nReason: *${reason}*`
      });
    } catch (error) {
      logger.error(`Failed to delete channel ${channelId}:`, error);
      return interaction.editReply({
        content: `❌ **Failed to delete channel**: ${error.message}`
      });
    }
  }
};
