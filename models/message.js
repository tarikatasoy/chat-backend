// models/message.js
export default (sequelize, DataTypes) => {
  const Message = sequelize.define(
    "Message",
    {
      body: { type: DataTypes.TEXT, allowNull: false },
      conversationId: { type: DataTypes.INTEGER, allowNull: false }
    },
    {
      // Sohbet geçmişi her zaman conversationId + id ile okunuyor
      indexes: [{ name: "messages_conversation_id_id", fields: ["conversationId", "id"] }]
    }
  );

  Message.associate = (models) => {
    Message.belongsTo(models.User, { foreignKey: "userId" });
    Message.belongsTo(models.DirectConversation, { foreignKey: "conversationId" });
  };

  return Message;
};
